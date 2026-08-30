import { describe, expect, test } from 'vitest'
import {
  buildSections,
  destinationTop,
  normalizeTop,
  type Section,
  sectionAt,
} from '../../src/features/reader/sections'
import type { OutlineEntry } from '../../src/lib/pdf'

/** Los destinos de pdf.js llegan con el tipo como `{ name }` en el índice 1 y
 *  la ref de página en el 0, que aquí no importa. */
const dest = (name: string, ...rest: unknown[]) => [{ num: 3, gen: 0 }, { name }, ...rest]

describe('destinationTop', () => {
  test('/XYZ guarda el top en el índice 3, después de left', () => {
    expect(destinationTop(dest('XYZ', 72, 640, null))).toBe(640)
  })

  test('/FitH y /FitBH guardan el top en el índice 2, sin left delante', () => {
    expect(destinationTop(dest('FitH', 512))).toBe(512)
    expect(destinationTop(dest('FitBH', 512))).toBe(512)
  })

  test('/FitR guarda el top al final, después de left, bottom y right', () => {
    expect(destinationTop(dest('FitR', 20, 100, 400, 700))).toBe(700)
  })

  test('los destinos que no fijan vertical dan null', () => {
    expect(destinationTop(dest('Fit'))).toBeNull()
    expect(destinationTop(dest('FitB'))).toBeNull()
    expect(destinationTop(dest('FitV', 72))).toBeNull()
    expect(destinationTop(dest('FitBV', 72))).toBeNull()
  })

  test('un /XYZ con top null significa «no muevas la vertical», no cero', () => {
    expect(destinationTop(dest('XYZ', 72, null, null))).toBeNull()
  })

  test('un destino roto no revienta: da null', () => {
    expect(destinationTop([])).toBeNull()
    expect(destinationTop(dest('XYZ'))).toBeNull()
    expect(destinationTop([{ num: 3, gen: 0 }, 'XYZ', 72, 640])).toBeNull()
  })
})

const section = (id: string, page: number, y: number | null): Section => ({
  id,
  title: id,
  depth: 0,
  page,
  y,
})

describe('sectionAt', () => {
  const sections = [
    section('uno', 2, 0.1),
    section('dos', 5, 0.62),
    section('tres', 9, null),
  ]

  test('una anotación cae en la última sección que empieza antes que ella', () => {
    expect(sectionAt(sections, 4, 0.3)?.id).toBe('uno')
    expect(sectionAt(sections, 7, 0.3)?.id).toBe('dos')
    expect(sectionAt(sections, 12, 0.3)?.id).toBe('tres')
  })

  test('dos secciones en la misma página se desempatan por la vertical', () => {
    const denso = [section('uno', 5, 0.12), section('dos', 5, 0.55)]
    expect(sectionAt(denso, 5, 0.3)?.id).toBe('uno')
    expect(sectionAt(denso, 5, 0.8)?.id).toBe('dos')
  })

  test('lo subrayado antes de la primera sección no tiene sección', () => {
    expect(sectionAt(sections, 1, 0.5)).toBeNull()
    expect(sectionAt(sections, 2, 0.05)).toBeNull()
  })

  test('una sección sin vertical empieza arriba de su página', () => {
    expect(sectionAt(sections, 9, 0)?.id).toBe('tres')
  })

  test('sin secciones no hay nada que agrupar', () => {
    expect(sectionAt([], 3, 0.5)).toBeNull()
  })
})

describe('normalizeTop', () => {
  test('el espacio PDF cuenta desde abajo y la página desde arriba: se voltea', () => {
    expect(normalizeTop(800, 800)).toBe(0)
    expect(normalizeTop(0, 800)).toBe(1)
    expect(normalizeTop(600, 800)).toBeCloseTo(0.25)
  })

  test('un destino fuera de la caja se recorta al borde en vez de salirse', () => {
    expect(normalizeTop(900, 800)).toBe(0)
    expect(normalizeTop(-50, 800)).toBe(1)
  })

  test('sin top o sin altura utilizable no hay vertical que dar', () => {
    expect(normalizeTop(null, 800)).toBeNull()
    expect(normalizeTop(600, 0)).toBeNull()
  })
})

const entry = (id: string, title: string, depth = 0): OutlineEntry => ({
  id,
  title,
  depth,
  dest: null,
  bold: false,
  italic: false,
})

describe('buildSections', () => {
  test('las entradas cuyo destino no resolvió se caen de la lista', () => {
    const out = buildSections([
      { entry: entry('a', 'Uno'), page: 3, y: 0.2 },
      { entry: entry('b', 'Rota'), page: null, y: null },
    ])
    expect(out.map((s) => s.id)).toEqual(['a'])
  })

  test('se ordenan por documento, que no siempre es el orden del índice', () => {
    const out = buildSections([
      { entry: entry('c', 'Tres'), page: 9, y: 0.1 },
      { entry: entry('a', 'Uno'), page: 2, y: 0.4 },
      { entry: entry('b', 'Dos'), page: 2, y: 0.8 },
    ])
    expect(out.map((s) => s.id)).toEqual(['a', 'b', 'c'])
  })

  test('el título y la profundidad viajan con la sección', () => {
    const [only] = buildSections([{ entry: entry('a', '3.2 Consistencia', 2), page: 4, y: 0.3 }])
    expect(only).toMatchObject({ title: '3.2 Consistencia', depth: 2, page: 4, y: 0.3 })
  })

  test('un PDF sin índice da una lista vacía, no un error', () => {
    expect(buildSections([])).toEqual([])
  })
})
