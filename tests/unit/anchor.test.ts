import { describe, expect, test } from 'vitest'
import {
  type AnchorLike,
  CONTEXT,
  describeAnchor,
  mergeRects,
  resolveAnchor,
} from '../../src/lib/anchor'
import type { NormRect } from '../../src/lib/db'
import { pageText } from './pageText'

/** Un registro con lo que `resolveAnchor` mira y nada más. */
const anchor = (partial: Partial<AnchorLike>): AnchorLike => ({
  quote: null,
  prefix: null,
  suffix: null,
  startOffset: null,
  endOffset: null,
  ...partial,
})

describe('resolveAnchor', () => {
  const HEAD = 'Antes de todo esto, cuando el mundo era joven, '
  const QUOTE = 'la memoria era un perro caprichoso'
  const TAIL = ' que dormía al sol. Después vinieron los relojes y nadie miró la sombra.'
  const ORIGINAL = HEAD + QUOTE + TAIL
  const AT = HEAD.length

  const saved = describeAnchor(pageText([ORIGINAL]), AT, AT + QUOTE.length)

  test('los offsets guardados ganan cuando el texto sigue donde estaba', () => {
    const page = pageText([ORIGINAL])
    expect(resolveAnchor(page, saved)).toEqual({
      ok: true,
      start: AT,
      end: AT + QUOTE.length,
      exact: true,
    })
  })

  test('el contexto guardado son 32 caracteres a cada lado', () => {
    expect(saved.prefix).toHaveLength(CONTEXT)
    expect(saved.suffix).toHaveLength(CONTEXT)
    expect(saved.quote).toBe(QUOTE)
  })

  test('de dos citas iguales gana la más cercana a startOffset', () => {
    // El texto se desplazó, así que los offsets ya no valen y hay que buscar.
    // Sin contexto, lo único que desempata es la distancia.
    const page = pageText(['XY gato gris. Un gato negro.'])
    const first = page.text.indexOf('gato')
    const second = page.text.indexOf('gato', first + 4)

    const near = resolveAnchor(page, anchor({ quote: 'gato', startOffset: 14, endOffset: 18 }))
    expect(near).toEqual({ ok: true, start: second, end: second + 4, exact: false })

    const far = resolveAnchor(page, anchor({ quote: 'gato', startOffset: 0, endOffset: 4 }))
    expect(far).toEqual({ ok: true, start: first, end: first + 4, exact: false })
  })

  // Para salir del camino exacto la página tiene que haber *movido* la cita:
  // comparar `slice(start, end)` solo mira la cita, así que cambiar lo de
  // alrededor sin desplazarla no rompe nada. De ahí que en los tres casos se
  // añada algo delante.
  test('degrada a prefix+quote cuando lo que cambió va detrás de la cita', () => {
    const page = pageText([`Nota al margen. ${HEAD}${QUOTE} y ya nadie miró jamás ningún reloj.`])
    const found = resolveAnchor(page, saved)

    expect(found).toMatchObject({ ok: true, exact: false })
    expect(found.ok && found.start).toBe(page.text.indexOf(QUOTE))
    expect(found.ok && page.text.slice(found.start, found.end)).toBe(QUOTE)
  })

  test('degrada a quote+suffix cuando lo que cambió va delante', () => {
    const page = pageText([`Ahora mismo, en mitad de la nada, ${QUOTE}${TAIL}`])
    const found = resolveAnchor(page, saved)

    expect(found).toMatchObject({ ok: true, exact: false })
    expect(found.ok && found.start).toBe(page.text.indexOf(QUOTE))
    expect(found.ok && page.text.slice(found.start, found.end)).toBe(QUOTE)
  })

  test('degrada a la cita sola cuando cambiaron los dos lados', () => {
    const page = pageText([`Otro comienzo cualquiera. ${QUOTE} Y un final que no era el suyo.`])
    const found = resolveAnchor(page, saved)

    expect(found).toMatchObject({ ok: true, exact: false })
    expect(found.ok && found.start).toBe(page.text.indexOf(QUOTE))
  })

  test('sin cita en la página se rinde: quien llama pinta los rects y marca huérfana', () => {
    const page = pageText(['Una página que ya no dice nada de aquello.'])
    expect(resolveAnchor(page, saved)).toEqual({ ok: false })
  })

  test('una cita vacía no ancla en ningún sitio', () => {
    const page = pageText([ORIGINAL])
    expect(resolveAnchor(page, anchor({ quote: '', startOffset: 0, endOffset: 0 }))).toEqual({
      ok: false,
    })
    expect(resolveAnchor(page, anchor({ quote: null }))).toEqual({ ok: false })
  })

  test('unos offsets fuera de rango no dan por bueno lo que no está ahí', () => {
    const page = pageText([ORIGINAL])
    const found = resolveAnchor(
      page,
      anchor({ quote: QUOTE, startOffset: 99_000, endOffset: 99_034 }),
    )
    expect(found).toEqual({ ok: true, start: AT, end: AT + QUOTE.length, exact: false })
  })

  test('unos offsets negativos tampoco: `slice` los cuenta desde el final', () => {
    // Un JSON tocado a mano puede traerlos, y `slice(-4, …)` devolvería la cita
    // de verdad con un `start` negativo que no señala a ninguna parte.
    const page = pageText(['prueba con gato'])
    const found = resolveAnchor(
      page,
      anchor({ quote: 'gato', startOffset: -4, endOffset: page.text.length }),
    )
    expect(found).toEqual({ ok: true, start: 11, end: 15, exact: false })
  })

  test('sin offsets se busca desde el principio de la página', () => {
    const page = pageText([ORIGINAL])
    const found = resolveAnchor(page, anchor({ quote: QUOTE }))
    expect(found).toEqual({ ok: true, start: AT, end: AT + QUOTE.length, exact: false })
  })

  test('la búsqueda de reserva ignora tildes y mayúsculas, como ⌘F', () => {
    const page = pageText(['El pájaro CANTÓ al amanecer.'])
    const found = resolveAnchor(page, anchor({ quote: 'pajaro canto' }))
    expect(found).toMatchObject({ ok: true, start: 3, end: 15 })
  })

  test('la cita cruza varios items: los offsets van sobre el texto concatenado', () => {
    // `hasEOL` mete un `\n` que no es de ningún item; los offsets lo cuentan.
    const page = pageText([['El perro', true], 'ladra al ', 'cartero.'])
    expect(page.text).toBe('El perro\nladra al cartero.')
    expect(page.starts).toEqual([0, 9, 18])

    const described = describeAnchor(page, 3, 14)
    expect(described.quote).toBe('perro\nladra')
    expect(resolveAnchor(page, described)).toEqual({ ok: true, start: 3, end: 14, exact: true })
  })
})

describe('mergeRects', () => {
  const rect = (x: number, y: number, w: number, h: number): NormRect => ({ x, y, w, h })

  test('funde los fragmentos de un renglón aunque lleguen desordenados', () => {
    // Un PDF puede pintar un renglón por trozos y en cualquier orden.
    const merged = mergeRects([
      rect(0.42, 0.2, 0.1, 0.02),
      rect(0.1, 0.2, 0.12, 0.02),
      rect(0.225, 0.2, 0.19, 0.02),
    ])
    expect(merged).toHaveLength(1)
    expect(merged[0]!.x).toBeCloseTo(0.1)
    expect(merged[0]!.y).toBeCloseTo(0.2)
    expect(merged[0]!.w).toBeCloseTo(0.42)
    expect(merged[0]!.h).toBeCloseTo(0.02)
  })

  test('dos columnas en la misma línea no se funden', () => {
    const merged = mergeRects([rect(0.08, 0.3, 0.34, 0.02), rect(0.56, 0.3, 0.34, 0.02)])
    expect(merged).toHaveLength(2)
    expect(merged[0]).toEqual(rect(0.08, 0.3, 0.34, 0.02))
    expect(merged[1]).toEqual(rect(0.56, 0.3, 0.34, 0.02))
  })

  test('un superíndice cuenta como parte de su renglón', () => {
    // Más bajo y más arriba que el texto, pero solapa de sobra en vertical.
    const line = rect(0.1, 0.2, 0.3, 0.02)
    const sup = rect(0.4, 0.196, 0.012, 0.011)
    const merged = mergeRects([line, sup])

    expect(merged).toHaveLength(1)
    expect(merged[0]!.x).toBeCloseTo(0.1)
    expect(merged[0]!.y).toBeCloseTo(0.196)
    expect(merged[0]!.w).toBeCloseTo(0.312)
  })

  test('un renglón de más abajo no se cuela en el de arriba', () => {
    const merged = mergeRects([rect(0.1, 0.2, 0.3, 0.02), rect(0.1, 0.24, 0.3, 0.02)])
    expect(merged).toHaveLength(2)
  })

  test('descarta los rectángulos sin superficie y devuelve en orden de lectura', () => {
    const merged = mergeRects([
      rect(0.1, 0.5, 0.2, 0.02),
      rect(0.5, 0.1, 0.0001, 0.02),
      rect(0.1, 0.1, 0.2, 0.02),
    ])
    expect(merged).toEqual([rect(0.1, 0.1, 0.2, 0.02), rect(0.1, 0.5, 0.2, 0.02)])
  })

  test('un hueco de un espacio se traga; uno de dos palabras, no', () => {
    expect(mergeRects([rect(0.1, 0.2, 0.1, 0.02), rect(0.207, 0.2, 0.1, 0.02)])).toHaveLength(1)
    expect(mergeRects([rect(0.1, 0.2, 0.1, 0.02), rect(0.22, 0.2, 0.1, 0.02)])).toHaveLength(2)
  })
})
