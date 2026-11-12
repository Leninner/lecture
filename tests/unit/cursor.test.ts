import { describe, expect, test } from 'vitest'
import { cursorPx, cursorSvg, cursorValue, hotspotPx } from '../../src/features/reader/cursorArt'
import { groupRows, lastRowAbove, rowIndexAt } from '../../src/features/reader/readingLines'
import { CURSOR_DEFAULTS, sanitizeCursorPrefs } from '../../src/store/cursor'

describe('sanitizeCursorPrefs', () => {
  test('sin nada guardado, los valores por defecto', () => {
    expect(sanitizeCursorPrefs(null)).toEqual(CURSOR_DEFAULTS)
    expect(sanitizeCursorPrefs('basura')).toEqual(CURSOR_DEFAULTS)
  })

  test('descarta valores desconocidos y recorta los números', () => {
    const prefs = sanitizeCursorPrefs({
      pointer: 'arcoiris',
      size: 9,
      aid: 'focus',
      focusLines: 4,
      lanternRadius: 10,
      halo: 'si',
    })
    expect(prefs.pointer).toBe('system')
    expect(prefs.size).toBe(3)
    expect(prefs.aid).toBe('focus')
    expect(prefs.focusLines).toBe(3)
    expect(prefs.lanternRadius).toBe(70)
    expect(prefs.halo).toBe(false)
  })

  test('la última ayuda sale de la actual si no estaba guardada', () => {
    expect(sanitizeCursorPrefs({ aid: 'lantern' }).lastAid).toBe('lantern')
    expect(sanitizeCursorPrefs({ aid: 'none' }).lastAid).toBe('ruler')
  })
})

describe('cursorArt', () => {
  test('escala desde 24 px y nunca pasa de 128', () => {
    expect(cursorPx(1)).toBe(24)
    expect(cursorPx(2)).toBe(48)
    expect(cursorPx(9)).toBe(128)
  })

  test('el SVG lleva el tamaño pedido', () => {
    expect(cursorSvg('arrow', 'classic', 2)).toContain('width="48" height="48"')
  })

  test('el valor CSS escala el punto caliente y deja un respaldo', () => {
    const arrow = cursorValue('arrow', 'contrast', 2)
    expect(arrow).toMatch(/^url\("data:image\/svg\+xml,.+"\) 8 5, default$/)
    const text = cursorValue('text', 'accent', 1.5)
    expect(text).toMatch(/\) 18 18, text$/)
  })

  test('el punto caliente de la I queda en el centro', () => {
    expect(hotspotPx('text', 2)).toEqual({ x: 24, y: 24 })
  })
})

describe('groupRows', () => {
  test('junta los spans de un mismo renglón y separa los demás', () => {
    const rows = groupRows([
      { x: 10, y: 100, w: 50, h: 12 },
      { x: 62, y: 101, w: 40, h: 11 }, // cursiva en el mismo renglón
      { x: 10, y: 118, w: 90, h: 12 },
      { x: 10, y: 136, w: 70, h: 12 },
    ])
    expect(rows).toHaveLength(3)
    expect(rows[0]).toEqual({ x: 10, y: 100, w: 92, h: 12 })
  })

  test('ignora cajas vacías', () => {
    expect(groupRows([{ x: 0, y: 0, w: 0, h: 10 }])).toEqual([])
  })

  test('renglón más cercano y último entero por encima', () => {
    const rows = groupRows([
      { x: 0, y: 0, w: 10, h: 10 },
      { x: 0, y: 20, w: 10, h: 10 },
      { x: 0, y: 40, w: 10, h: 10 },
    ])
    expect(rowIndexAt(rows, 24)).toBe(1)
    expect(rowIndexAt(rows, 500)).toBe(2)
    expect(rowIndexAt([], 5)).toBe(-1)
    expect(lastRowAbove(rows, 45)).toBe(1)
    expect(lastRowAbove(rows, 5)).toBe(-1)
  })
})
