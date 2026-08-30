import { describe, expect, test } from 'vitest'
import { TAP_SLOP, TAP_TIME, TURN_MS, zoneAt } from '../../src/features/reader/chrome'

/** El lienzo de lectura de un teléfono. */
const box = { width: 390, height: 780 }

/** Las dos disposiciones: la que pagina y la que se lee en continuo. */
const paged = (x: number, y: number) => zoneAt(x, y, box, true)
const flowing = (x: number, y: number) => zoneAt(x, y, box, false)

describe('zoneAt', () => {
  test('el centro del papel alterna las barras', () => {
    expect(flowing(195, 390)).toBe('bars')
    expect(paged(195, 390)).toBe('bars')
  })

  test('paginando, los lados pasan hoja', () => {
    expect(paged(20, 390)).toBe('back')
    expect(paged(370, 390)).toBe('forward')
  })

  test('en continuo los lados no dicen nada: no hay «siguiente» que valga', () => {
    expect(flowing(20, 390)).toBeNull()
    expect(flowing(370, 390)).toBeNull()
  })

  test('arriba y abajo no cuenta nunca, ni para pasar hoja', () => {
    // Ahí viven las barras y ahí es donde se agarra el aparato.
    expect(paged(195, 20)).toBeNull()
    expect(paged(195, 760)).toBeNull()
    expect(paged(20, 20)).toBeNull()
    expect(paged(370, 760)).toBeNull()
  })

  test('las columnas empiezan poco más allá de una quinta parte de cada lado', () => {
    expect(paged(0.23 * box.width, 390)).toBe('bars')
    expect(paged(0.21 * box.width, 390)).toBe('back')
    expect(paged(0.77 * box.width, 390)).toBe('bars')
    expect(paged(0.79 * box.width, 390)).toBe('forward')
    expect(paged(195, 0.23 * box.height)).toBe('bars')
    expect(paged(195, 0.21 * box.height)).toBeNull()
  })

  test('sin lienzo que medir no hay toque que valga', () => {
    expect(zoneAt(0, 0, { width: 0, height: 0 }, true)).toBeNull()
  })

  test('el toque llega justo hasta donde empieza la pulsación larga', () => {
    // Los dos números se tocan y no dejan hueco: un dedo apoyado un poco más
    // de la cuenta tiene que seguir siendo un toque, porque si no no es nada
    // —ni pasa hoja ni marca— y parece que la app no responde. Quién manda en
    // el límite lo decide el borrador abierto, no el reloj.
    expect(TAP_TIME).toBe(300)
    expect(TAP_SLOP).toBeGreaterThan(0)
  })

  test('pasar hoja dura menos que aguantar para subrayar', () => {
    // Si la hoja tardase más de lo que cuesta decidir marcar texto, el lector
    // parecería lento justo en lo que más se repite.
    expect(TURN_MS).toBeGreaterThan(0)
    expect(TURN_MS).toBeLessThan(TAP_TIME)
  })
})
