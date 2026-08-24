import { describe, expect, test } from 'vitest'
import {
  buildLayout,
  GAP,
  type LayoutInput,
  resolveLayout,
  type Screen,
  SHAPE,
  slotAt,
} from '../../src/features/reader/layout'
import type { PageSize } from '../../src/lib/pdf'

const A4: PageSize = { width: 600, height: 800 }
const WIDE_PAGE: PageSize = { width: 900, height: 400 }

const input = (over: Partial<LayoutInput> = {}): LayoutInput => ({
  pageCount: 4,
  sizes: [A4, A4, A4, A4],
  baseSize: A4,
  scale: 1,
  pad: { x: 12, top: 16, bottom: 16 },
  visible: { width: 390, height: 700 },
  ...over,
})

describe('SHAPE', () => {
  test('los cuatro modos son tres ejes de decisión, no cuatro implementaciones', () => {
    expect(SHAPE.flow).toEqual({ axis: 'y', perSlot: 1, snap: false })
    expect(SHAPE.page).toEqual({ axis: 'y', perSlot: 1, snap: true })
    expect(SHAPE.book).toEqual({ axis: 'y', perSlot: 2, snap: false })
    expect(SHAPE.swipe).toEqual({ axis: 'x', perSlot: 1, snap: true })
  })
})

describe('buildLayout · flow', () => {
  test('un hueco por página, apiladas y separadas por GAP', () => {
    const { slots, axis } = buildLayout('flow', input())
    expect(axis).toBe('y')
    expect(slots.map((s) => s.pages)).toEqual([[0], [1], [2], [3]])
    expect(slots.map((s) => s.offset)).toEqual([16, 836, 1656, 2476])
    expect(slots.every((s) => s.size === 800)).toBe(true)
  })

  test('el hueco mide lo que la página, no lo que la ventana', () => {
    // Es lo que separa `flow` de `page`: aquí la hoja manda.
    const { slots } = buildLayout('flow', input({ visible: { width: 390, height: 2000 } }))
    expect(slots[0]?.size).toBe(800)
  })

  test('cross es la página más ancha más los márgenes laterales', () => {
    const { cross } = buildLayout('flow', input({ sizes: [A4, WIDE_PAGE, A4, A4] }))
    expect(cross).toBe(900 + 12 * 2)
  })

  test('una página sin medida conocida usa la base', () => {
    const { slots } = buildLayout('flow', input({ sizes: [A4, null, null, null] }))
    expect(slots.map((s) => s.size)).toEqual([800, 800, 800, 800])
  })

  test('la escala multiplica y se trunca, como hoy', () => {
    const { slots } = buildLayout('flow', input({ scale: 0.5735 }))
    expect(slots[0]?.size).toBe(Math.floor(800 * 0.5735))
  })
})

describe('buildLayout · page', () => {
  test('el hueco llena el alto visible para poder encajar', () => {
    // Con `fit: 'page'` la hoja ya viene reducida; el hueco la estira hasta
    // llenar la ventana para que el snap tenga a qué agarrarse.
    const { slots } = buildLayout('page', input({ scale: 0.5 }))
    expect(slots.every((s) => s.size === 700)).toBe(true)
    expect(slots.map((s) => s.offset)).toEqual([16, 736, 1456, 2176])
  })

  test('al ampliar por encima del alto visible manda la hoja', () => {
    // Y entonces el snap ya está apagado, así que el hueco puede crecer.
    const { slots } = buildLayout('page', input({ scale: 2 }))
    expect(slots[0]?.size).toBe(1600)
  })
})

describe('buildLayout · book', () => {
  test('la portada va suelta y luego se emparejan', () => {
    const { slots } = buildLayout('book', input({ pageCount: 5, sizes: Array(5).fill(A4) }))
    expect(slots.map((s) => s.pages)).toEqual([[0], [1, 2], [3, 4]])
  })

  test('un pliego mide lo que su hoja más alta', () => {
    const tall: PageSize = { width: 600, height: 1000 }
    const { slots } = buildLayout('book', input({ sizes: [A4, A4, tall, A4] }))
    expect(slots[1]?.size).toBe(1000)
  })

  test('cross cuenta las dos hojas y el hueco entre ellas', () => {
    const { cross } = buildLayout('book', input())
    expect(cross).toBe(600 * 2 + GAP + 12 * 2)
  })

  test('slotOf lleva de página a hueco', () => {
    const { slotOf } = buildLayout('book', input({ pageCount: 5, sizes: Array(5).fill(A4) }))
    expect(slotOf).toEqual([0, 1, 1, 2, 2])
  })
})

describe('buildLayout · swipe', () => {
  test('el eje principal es horizontal', () => {
    const { axis, slots } = buildLayout('swipe', input())
    expect(axis).toBe('x')
    // Arranca en pad.x, no en pad.top: en horizontal el margen principal es el lateral.
    expect(slots[0]?.offset).toBe(12)
  })

  test('el hueco llena el ancho visible', () => {
    const { slots } = buildLayout('swipe', input({ visible: { width: 900, height: 700 } }))
    expect(slots.every((s) => s.size === 900)).toBe(true)
  })

  test('cross es el alto, y lleva los insets porque las barras siguen arriba y abajo', () => {
    const { cross } = buildLayout('swipe', input({ pad: { x: 12, top: 62, bottom: 80 } }))
    expect(cross).toBe(800 + 62 + 80)
  })
})

describe('buildLayout · test dorado', () => {
  /** El algoritmo de `PageList` antes del refactor, copiado tal cual. */
  function legacy(inp: LayoutInput) {
    const offsets: number[] = []
    const heights: number[] = []
    let top = inp.pad.top
    let widest = 0
    for (let i = 0; i < inp.pageCount; i++) {
      const size = inp.sizes[i] ?? inp.baseSize ?? { width: 612, height: 792 }
      const height = Math.max(1, Math.floor(size.height * inp.scale))
      offsets.push(top)
      heights.push(height)
      widest = Math.max(widest, Math.floor(size.width * inp.scale))
      top += height + GAP
    }
    return { offsets, heights, widest, total: Math.max(0, top - GAP) + inp.pad.bottom }
  }

  const cases: Array<[string, LayoutInput]> = [
    ['páginas iguales', input()],
    ['alturas distintas', input({ sizes: [A4, WIDE_PAGE, { width: 600, height: 1200 }, A4] })],
    ['medidas aún desconocidas', input({ sizes: [A4, null, null, null] })],
    ['con zoom', input({ scale: 1.75 })],
    ['con los insets de móvil', input({ pad: { x: 12, top: 62, bottom: 80 } })],
    ['documento vacío', input({ pageCount: 0, sizes: [] })],
    ['una sola página', input({ pageCount: 1, sizes: [A4] })],
  ]

  test.each(cases)('flow da los mismos números que hoy: %s', (_name, inp) => {
    const old = legacy(inp)
    const next = buildLayout('flow', inp)
    expect(next.slots.map((s) => s.offset)).toEqual(old.offsets)
    expect(next.slots.map((s) => s.size)).toEqual(old.heights)
    expect(next.total).toBe(old.total)
    expect(next.cross).toBe(old.widest + inp.pad.x * 2)
  })
})

describe('slotAt', () => {
  const { slots } = buildLayout('flow', input())

  test('encuentra el hueco que ocupa una posición', () => {
    expect(slotAt(slots, 16)).toBe(0)
    expect(slotAt(slots, 900)).toBe(1)
  })

  test('por encima del final devuelve el último', () => {
    // Pasa al rebotar el scroll al final del documento.
    expect(slotAt(slots, 99_999)).toBe(3)
  })

  test('sin huecos devuelve 0', () => {
    expect(slotAt([], 100)).toBe(0)
  })
})

describe('resolveLayout', () => {
  const screen = (over: Partial<Screen> = {}): Screen => ({
    coarse: true,
    portrait: true,
    width: 390,
    ...over,
  })

  test('con ratón siempre continuo, mida lo que mida la ventana', () => {
    expect(resolveLayout('auto', screen({ coarse: false }))).toBe('flow')
    expect(resolveLayout('auto', screen({ coarse: false, width: 1600, portrait: false }))).toBe('flow')
  })

  test('con dedo y en vertical, una página cada vez', () => {
    expect(resolveLayout('auto', screen())).toBe('page')
    expect(resolveLayout('auto', screen({ width: 820 }))).toBe('page')
  })

  test('con dedo, en horizontal y si caben dos hojas, libro', () => {
    expect(resolveLayout('auto', screen({ portrait: false, width: 1180 }))).toBe('book')
  })

  test('con dedo y en horizontal estrecho, una página cada vez', () => {
    expect(resolveLayout('auto', screen({ portrait: false, width: 844 }))).toBe('page')
  })

  test('«Automático» nunca elige swipe', () => {
    // Que la app se pusiera sola en horizontal sería una sorpresa desagradable.
    const todas = [
      screen(),
      screen({ coarse: false }),
      screen({ portrait: false, width: 1180 }),
      screen({ portrait: false, width: 844 }),
    ]
    expect(todas.map((s) => resolveLayout('auto', s))).not.toContain('swipe')
  })

  test('una elección explícita se respeta', () => {
    expect(resolveLayout('swipe', screen({ coarse: false, width: 1600 }))).toBe('swipe')
    expect(resolveLayout('flow', screen())).toBe('flow')
  })

  test('libro guardado en pantalla estrecha cae a continuo', () => {
    // Doble página *es* el modo continuo emparejando hojas: es su pariente.
    expect(resolveLayout('book', screen({ width: 390 }))).toBe('flow')
  })

  test('el recorte es al resolver, no al guardar', () => {
    // Girar el tablet tiene que devolver el libro sin volver a elegirlo.
    expect(resolveLayout('book', screen({ portrait: true, width: 820 }))).toBe('flow')
    expect(resolveLayout('book', screen({ portrait: false, width: 1180 }))).toBe('book')
  })
})
