import { describe, expect, test } from 'vitest'
import { CHROME_START, type ChromeView, nextChrome } from '../../src/features/reader/chrome'

/** Un documento largo en una ventana de teléfono. */
const view = (top: number, extra: Partial<ChromeView> = {}): ChromeView => ({
  top,
  height: 800,
  total: 10_000,
  ...extra,
})

const hidden = { shown: false, pivot: 500 }

describe('nextChrome', () => {
  test('empieza con las barras a la vista', () => {
    expect(CHROME_START.shown).toBe(true)
  })

  test('no oculta nada mientras se lee el principio del documento', () => {
    // Bajar dentro de los primeros 80 px es acomodarse, no leer.
    const next = nextChrome(CHROME_START, view(60))
    expect(next.shown).toBe(true)
  })

  test('oculta al bajar 12 px fuera de la zona de arriba', () => {
    const next = nextChrome({ shown: true, pivot: 300 }, view(312))
    expect(next.shown).toBe(false)
  })

  test('no oculta con un temblor de pocos píxeles', () => {
    const next = nextChrome({ shown: true, pivot: 300 }, view(308))
    expect(next.shown).toBe(true)
  })

  test('vuelve a mostrar al subir 8 px', () => {
    const next = nextChrome(hidden, view(492))
    expect(next.shown).toBe(true)
  })

  test('no muestra con un temblor hacia arriba', () => {
    const next = nextChrome(hidden, view(495))
    expect(next.shown).toBe(false)
  })

  test('muestra siempre al volver a la zona de arriba', () => {
    expect(nextChrome(hidden, view(40)).shown).toBe(true)
  })

  test('muestra siempre al llegar al final del documento', () => {
    // Abajo del todo no queda scroll con el que volver a sacarlas.
    expect(nextChrome(hidden, view(9200)).shown).toBe(true)
  })

  test('mide el giro desde el punto de retorno, no desde donde empezó el gesto', () => {
    // Sube 10 px (asoman) y vuelve a bajar 12 desde ahí: se van otra vez.
    // Midiendo desde el 500 original, esos 12 px serían solo 2 y no pasaría nada.
    const shown = nextChrome(hidden, view(490))
    expect(shown.shown).toBe(true)
    expect(nextChrome(shown, view(502)).shown).toBe(false)
  })

  test('un documento más corto que la ventana no oculta nunca', () => {
    // Sin scroll real, ocultar dejaría las barras fuera para siempre.
    const next = nextChrome(CHROME_START, view(0, { total: 600 }))
    expect(next.shown).toBe(true)
  })
})
