import { describe, expect, test } from 'vitest'
import { chooseHand, majorityLabel, type TrackedHand } from '../../src/lib/gestures/tracker'
import { sanitizeSigns } from '../../src/store/gestures'

/** Una mano cuadrada de `size` de lado, para comparar tamaños. */
const hand = (label: 'Left' | 'Right', size: number, score = 0.9): TrackedHand => ({
  points: Array.from({ length: 21 }, (_, i) => ({ x: 0.3 + (i % 2) * size, y: 0.3 + (i % 3 === 0 ? size : 0) })),
  world: null,
  label,
  score,
})

describe('chooseHand', () => {
  test('con la mano aprendida, solo esa cuenta aunque la otra esté más cerca', () => {
    const right = hand('Right', 0.1)
    const left = hand('Left', 0.3)
    expect(chooseHand([left, right], 'Right')).toBe(right)
  })

  test('si solo está la otra mano, no hay mano', () => {
    expect(chooseHand([hand('Left', 0.3)], 'Right')).toBe(null)
  })

  test('sin mano aprendida, la más grande en la imagen', () => {
    const near = hand('Left', 0.3)
    expect(chooseHand([hand('Right', 0.1), near], null)).toBe(near)
    expect(chooseHand([], null)).toBe(null)
  })

  test('con dos manos de la misma etiqueta, la de más confianza', () => {
    const sure = hand('Right', 0.1, 0.95)
    expect(chooseHand([hand('Right', 0.2, 0.6), sure], 'Right')).toBe(sure)
  })
})

describe('majorityLabel', () => {
  test('la que más se repite al grabar', () => {
    expect(majorityLabel(['Right', 'Right', 'Left'])).toBe('Right')
    expect(majorityLabel(['Left', 'Left', 'Right'])).toBe('Left')
    expect(majorityLabel([])).toBe(null)
  })
})

describe('mano guardada', () => {
  test('se conserva si es válida y se descarta si no', () => {
    expect(sanitizeSigns({ samples: {}, snapshots: {}, handLabel: 'Left' }).handLabel).toBe('Left')
    expect(sanitizeSigns({ samples: {}, snapshots: {}, handLabel: 'izquierda' }).handLabel).toBe(null)
    expect(sanitizeSigns(null).handLabel).toBe(null)
  })
})
