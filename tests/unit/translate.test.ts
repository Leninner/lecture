import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import { db, wipeEverything } from '../../src/lib/db'
import { cacheKey, pruneCache, readCache, writeCache } from '../../src/lib/translate/cache'
import { chunk, parseResponse } from '../../src/lib/translate/mymemory'
import { translate } from '../../src/lib/translate'
import { MAX_CHARS, pickProvider, TranslationError } from '../../src/lib/translate/provider'

describe('chunk', () => {
  test('un texto que cabe sale en un solo trozo', () => {
    expect(chunk('Primero fue el silencio.', 500)).toEqual(['Primero fue el silencio.'])
  })

  test('ningún trozo pasa del tope', () => {
    const text = 'Uno dos tres. '.repeat(120)
    for (const piece of chunk(text, 500)) {
      expect(new TextEncoder().encode(piece).length).toBeLessThanOrEqual(500)
    }
  })

  test('recompone el texto original al unir con un espacio', () => {
    const text = 'Primero fue el silencio. Después, la música. Y al final, nada.'
    expect(chunk(text, 24).join(' ')).toBe(text)
  })

  test('corta por frontera de frase mientras pueda', () => {
    const text = 'Uno. Dos. Tres.'
    expect(chunk(text, 9)).toEqual(['Uno. Dos.', 'Tres.'])
  })

  test('mide bytes y no caracteres', () => {
    // 11 caracteres pero 21 bytes en UTF-8: con un tope de 12 hay que partir.
    const text = 'ñññññ ñññññ'
    expect(text).toHaveLength(11)
    expect(new TextEncoder().encode(text).length).toBe(21)
    expect(chunk(text, 12).length).toBeGreaterThan(1)
  })

  test('nunca parte una palabra por la mitad', () => {
    const text = 'antidisestablishmentarianism corto'
    expect(chunk(text, 30)).toEqual(['antidisestablishmentarianism', 'corto'])
  })

  test('una palabra más larga que el tope sale entera y sola', () => {
    // Partirla daría una traducción de basura. Es preferible pasarse.
    const word = 'a'.repeat(40)
    expect(chunk(`${word} y`, 10)).toEqual([word, 'y'])
  })

  test('un texto en blanco no genera trozos', () => {
    expect(chunk('   ', 500)).toEqual([])
  })
})

describe('parseResponse', () => {
  test('devuelve la traducción de una respuesta normal', () => {
    const body = { responseData: { translatedText: 'First came the silence.' }, responseStatus: 200 }
    expect(parseResponse(body)).toBe('First came the silence.')
  })

  test('la cuota agotada llega con HTTP 200 y se detecta en el cuerpo', () => {
    const body = {
      responseData: { translatedText: 'Lo que sea' },
      quotaFinished: true,
      responseStatus: 200,
    }
    expect(() => parseResponse(body)).toThrowError(
      expect.objectContaining({ kind: 'quota' }) as Error,
    )
  })

  test('el aviso colado en translatedText también es cuota', () => {
    const body = {
      responseData: {
        translatedText: 'MYMEMORY WARNING: YOU USED ALL AVAILABLE FREE TRANSLATIONS FOR TODAY.',
      },
      responseStatus: 403,
    }
    expect(() => parseResponse(body)).toThrowError(
      expect.objectContaining({ kind: 'quota' }) as Error,
    )
  })

  test('un responseStatus de error sin marca de cuota es un fallo', () => {
    const body = { responseData: { translatedText: '' }, responseStatus: 500 }
    expect(() => parseResponse(body)).toThrowError(
      expect.objectContaining({ kind: 'failed' }) as Error,
    )
  })

  test('un cuerpo que no tiene la forma esperada es un fallo', () => {
    expect(() => parseResponse({ nada: true })).toThrowError(TranslationError)
  })
})

describe('caché', () => {
  beforeEach(async () => {
    await db.translations.clear()
  })

  test('la misma entrada da la misma clave', () => {
    expect(cacheKey('hola', 'es', 'en')).toBe(cacheKey('hola', 'es', 'en'))
  })

  test('cambiar el par de idiomas cambia la clave', () => {
    expect(cacheKey('hola', 'es', 'en')).not.toBe(cacheKey('hola', 'es', 'fr'))
    expect(cacheKey('hola', 'es', 'en')).not.toBe(cacheKey('hola', 'ca', 'en'))
  })

  test('lo escrito se vuelve a leer', async () => {
    await writeCache('silencio', 'es', 'en', 'silence')
    expect(await readCache('silencio', 'es', 'en')).toBe('silence')
  })

  test('leer con otro destino no encuentra nada', async () => {
    await writeCache('silencio', 'es', 'en', 'silence')
    expect(await readCache('silencio', 'es', 'fr')).toBeNull()
  })

  test('una colisión de hash no devuelve la traducción equivocada', async () => {
    // Se fuerza la colisión escribiendo a mano con la clave de otro texto.
    await db.translations.put({
      key: cacheKey('uno', 'es', 'en'),
      text: 'un texto completamente distinto',
      result: 'wrong',
      at: 1,
    })
    expect(await readCache('uno', 'es', 'en')).toBeNull()
  })

  test('la poda se lleva las más viejas y deja las recientes', async () => {
    for (let i = 0; i < 6; i++) {
      await db.translations.put({ key: `k${i}`, text: `t${i}`, result: `r${i}`, at: i })
    }
    await pruneCache(5, 2)

    const left = (await db.translations.toArray()).map((row) => row.key).sort()
    expect(left).toEqual(['k2', 'k3', 'k4', 'k5'])
  })

  test('borrar todos los datos se lleva también la caché', async () => {
    // Quien pulsa «Borrar datos» quiere recuperar el espacio, y estas filas lo
    // ocupan igual que los documentos.
    await writeCache('silencio', 'es', 'en', 'silence')
    await wipeEverything()
    expect(await db.translations.count()).toBe(0)
  })

  test('por debajo del tope la poda no toca nada', async () => {
    await db.translations.put({ key: 'k0', text: 't', result: 'r', at: 0 })
    await pruneCache(5, 2)
    expect(await db.translations.count()).toBe(1)
  })
})

describe('pickProvider', () => {
  const fakeTranslator = (state: string) => ({
    availability: () => Promise.resolve(state),
    create: () => Promise.resolve({ translate: (t: string) => Promise.resolve(t) }),
  })

  test('sin la API del navegador se cae a MyMemory', async () => {
    delete (globalThis as Record<string, unknown>).Translator
    expect((await pickProvider('en', 'es')).id).toBe('mymemory')
  })

  test('con la API disponible se prefiere la nativa', async () => {
    ;(globalThis as Record<string, unknown>).Translator = fakeTranslator('available')
    expect((await pickProvider('en', 'fr')).id).toBe('native')
  })

  test('un paquete por descargar cuenta como disponible', async () => {
    ;(globalThis as Record<string, unknown>).Translator = fakeTranslator('downloadable')
    expect((await pickProvider('en', 'it')).id).toBe('native')
  })

  test('un par que la nativa no soporta se cae a MyMemory', async () => {
    ;(globalThis as Record<string, unknown>).Translator = fakeTranslator('unavailable')
    expect((await pickProvider('en', 'pt')).id).toBe('mymemory')
  })
})

describe('translate', () => {
  let calls = 0

  /** Un `Translator` de mentira en el global, como el que trae Chrome. Se usa
   *  un par de idiomas distinto en cada prueba porque tanto el proveedor
   *  elegido como la instancia nativa se memorizan por par. */
  function installFakeNative(): void {
    calls = 0
    ;(globalThis as Record<string, unknown>).Translator = {
      availability: () => Promise.resolve('available'),
      create: () =>
        Promise.resolve({
          translate: (text: string) => {
            calls++
            return Promise.resolve(`[${text}]`)
          },
        }),
    }
  }

  beforeEach(async () => {
    await db.translations.clear()
    installFakeNative()
  })

  test('una selección por encima del tope no se pide a nadie', async () => {
    const long = 'a'.repeat(MAX_CHARS + 1)
    await expect(translate(long, 'de', 'sv', new AbortController().signal)).rejects.toThrowError(
      expect.objectContaining({ kind: 'too-long' }) as Error,
    )
    expect(calls).toBe(0)
  })

  test('un acierto de caché no llega al proveedor', async () => {
    await writeCache('silencio', 'nl', 'pl', 'cisza')

    expect(await translate('silencio', 'nl', 'pl', new AbortController().signal)).toBe('cisza')
    expect(calls).toBe(0)
  })

  test('lo que devuelve el proveedor queda en la caché', async () => {
    const signal = new AbortController().signal

    expect(await translate('silencio', 'ru', 'tr', signal)).toBe('[silencio]')
    expect(await readCache('silencio', 'ru', 'tr')).toBe('[silencio]')

    // Y la segunda vez ya no se pregunta.
    expect(await translate('silencio', 'ru', 'tr', signal)).toBe('[silencio]')
    expect(calls).toBe(1)
  })

  test('un texto en blanco no gasta nada', async () => {
    expect(await translate('   ', 'ja', 'ko', new AbortController().signal)).toBe('')
    expect(calls).toBe(0)
  })
})

/** El caso que se comió la traducción en Chrome: `Translator` existe y dice que
 *  el par está disponible, pero `create()` se cae —el modelo on-device no baja—.
 *  Sin salida, el par queda condenado: el proveedor se memoriza y «Reintentar»
 *  vuelve a estrellarse contra lo mismo. */
describe('translate · cuando la nativa se cae', () => {
  const original = globalThis.fetch
  let creates = 0
  let fetches = 0

  beforeEach(async () => {
    await db.translations.clear()
    creates = 0
    fetches = 0
    ;(globalThis as Record<string, unknown>).Translator = {
      availability: () => Promise.resolve('available'),
      create: () => {
        creates++
        return Promise.reject(new Error('el modelo on-device no se pudo bajar'))
      },
    }
    globalThis.fetch = ((input: RequestInfo | URL) => {
      fetches++
      const q = new URL(String(input)).searchParams.get('q') ?? ''
      return Promise.resolve(
        new Response(
          JSON.stringify({ responseData: { translatedText: `MM(${q})` }, responseStatus: 200 }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      )
    }) as typeof fetch
  })

  afterEach(() => {
    globalThis.fetch = original
  })

  test('la traducción sale igual, por MyMemory', async () => {
    const signal = new AbortController().signal

    expect(await translate('silencio', 'ca', 'ar', signal)).toBe('MM(silencio)')
    expect(fetches).toBe(1)
  })

  test('el par no vuelve a intentar la nativa en toda la sesión', async () => {
    const signal = new AbortController().signal

    await translate('primero', 'zh', 'sv', signal)
    await translate('segundo', 'zh', 'sv', signal)

    // Un solo intento fallido: el segundo texto ya sale derecho por MyMemory
    // en vez de esperar otra vez a un modelo que no va a llegar.
    expect(creates).toBe(1)
    expect(fetches).toBe(2)
  })
})
