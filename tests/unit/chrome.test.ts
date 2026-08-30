import { describe, expect, test } from 'vitest'
import { inCenter, TAP_SLOP, TAP_TIME } from '../../src/features/reader/chrome'

/** El lienzo de lectura de un teléfono. */
const box = { width: 390, height: 780 }

describe('inCenter', () => {
  test('el centro del papel alterna las barras', () => {
    expect(inCenter(195, 390, box)).toBe(true)
  })

  test('los bordes no', () => {
    // Arriba y abajo viven las propias barras.
    expect(inCenter(195, 20, box)).toBe(false)
    expect(inCenter(195, 760, box)).toBe(false)
    // Y a los lados se apoyan los pulgares al sujetar el teléfono.
    expect(inCenter(10, 390, box)).toBe(false)
    expect(inCenter(380, 390, box)).toBe(false)
  })

  test('la zona llega hasta poco más de una quinta parte de cada lado', () => {
    expect(inCenter(0.23 * box.width, 390, box)).toBe(true)
    expect(inCenter(0.21 * box.width, 390, box)).toBe(false)
    expect(inCenter(195, 0.23 * box.height, box)).toBe(true)
    expect(inCenter(195, 0.21 * box.height, box)).toBe(false)
  })

  test('sin lienzo que medir no hay toque que valga', () => {
    expect(inCenter(0, 0, { width: 0, height: 0 })).toBe(false)
  })

  test('el toque cabe dentro de la pulsación larga que empieza a subrayar', () => {
    // Si aguantar para marcar contara además como toque, marcar texto movería
    // las barras debajo del popover.
    expect(TAP_TIME).toBeGreaterThan(0)
    expect(TAP_TIME).toBeLessThan(400)
    expect(TAP_SLOP).toBeGreaterThan(0)
  })
})
