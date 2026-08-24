import { describe, expect, test } from 'vitest'
import { keepAwake, type WakeLockDeps, type WakeLockSentinel } from '../../src/lib/wakeLock'

/** Deja correr las promesas pendientes: pedir el lock es asíncrono. */
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

/** El sentinel de verdad lleva `released`; `keepAwake` no lo mira, pero las
 *  pruebas sí necesitan saber si se soltó. */
interface FakeSentinel extends WakeLockSentinel {
  released: boolean
}

function makeSentinel(): FakeSentinel {
  const sentinel: FakeSentinel = {
    released: false,
    release: async () => {
      sentinel.released = true
    },
  }
  return sentinel
}

/** Un navegador de mentira con lo justo: conceder locks, ocultar la pestaña y
 *  negarse. El de verdad no existe en Node y en Playwright no se puede afirmar
 *  nada sobre la pantalla. */
function harness() {
  const granted: FakeSentinel[] = []
  let visible = true
  let deny = false
  let listener: (() => void) | null = null

  const deps: WakeLockDeps = {
    request: async () => {
      if (deny) throw new Error('denegado por ahorro de batería')
      const sentinel = makeSentinel()
      granted.push(sentinel)
      return sentinel
    },
    visible: () => visible,
    onVisibilityChange: (fn) => {
      listener = fn
      return () => {
        listener = null
      }
    },
  }

  return {
    deps,
    granted,
    get listening() {
      return listener !== null
    },
    setVisible: (value: boolean) => {
      visible = value
    },
    setDeny: (value: boolean) => {
      deny = value
    },
    /** El navegador oculta la pestaña: suelta el lock por su cuenta y avisa. */
    hide: () => {
      visible = false
      void granted.at(-1)?.release()
      listener?.()
    },
    /** Igual, pero sin marcar el sentinel: la spec no promete que la bandera
     *  esté puesta ya cuando llega el `visibilitychange`. */
    hideQuietly: () => {
      visible = false
      listener?.()
    },
    show: () => {
      visible = true
      listener?.()
    },
  }
}

describe('keepAwake', () => {
  test('pide el lock al arrancar', async () => {
    const h = harness()
    keepAwake(h.deps)
    await flush()
    expect(h.granted).toHaveLength(1)
  })

  test('suelta el lock al parar', async () => {
    const h = harness()
    const stop = keepAwake(h.deps)
    await flush()
    stop()
    await flush()
    expect(h.granted[0]?.released).toBe(true)
  })

  test('se da de baja de visibilitychange al parar', async () => {
    const h = harness()
    const stop = keepAwake(h.deps)
    await flush()
    stop()
    expect(h.listening).toBe(false)
  })

  test('vuelve a pedirlo al volver a la pestaña', async () => {
    // El navegador lo suelta al ocultar y no lo devuelve solo: sin esto,
    // atender un mensaje deja la pantalla apagándose el resto de la lectura.
    const h = harness()
    keepAwake(h.deps)
    await flush()
    h.hide()
    await flush()
    h.show()
    await flush()
    expect(h.granted).toHaveLength(2)
  })

  test('vuelve a pedirlo aunque el navegador no marque el lock como soltado', async () => {
    // Fiarse de `released` deja la pantalla apagándose a partir del primer
    // cambio de app en cualquier navegador que ponga la bandera después de
    // avisar. Basta con saber que la pestaña se ocultó.
    const h = harness()
    keepAwake(h.deps)
    await flush()
    h.hideQuietly()
    await flush()
    h.show()
    await flush()
    expect(h.granted).toHaveLength(2)
  })

  test('no lo pide con la pestaña oculta', async () => {
    const h = harness()
    h.setVisible(false)
    keepAwake(h.deps)
    await flush()
    expect(h.granted).toHaveLength(0)
  })

  test('no pide otro si el que tiene sigue vivo', async () => {
    const h = harness()
    keepAwake(h.deps)
    await flush()
    h.show()
    await flush()
    expect(h.granted).toHaveLength(1)
  })

  test('un rechazo del navegador no revienta nada', async () => {
    // Chrome se niega con el ahorro de batería puesto. No es un fallo que
    // reportar: es que hoy no toca.
    const h = harness()
    h.setDeny(true)
    const stop = keepAwake(h.deps)
    await flush()
    expect(h.granted).toHaveLength(0)
    expect(() => stop()).not.toThrow()
  })

  test('parar antes de que llegue el lock lo suelta igual', async () => {
    // El `request` sigue en vuelo cuando se sale del lector. Si nadie recoge
    // el sentinel que llega tarde, la pantalla se queda encendida para siempre.
    const h = harness()
    const stop = keepAwake(h.deps)
    stop()
    await flush()
    expect(h.granted[0]?.released).toBe(true)
  })
})
