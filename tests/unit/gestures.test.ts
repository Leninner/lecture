import { describe, expect, test } from 'vitest'
import { nextWord } from '../../src/features/reader/caret'
import { baseFeatures, FEATURE_LENGTH, featuresOf, Trail } from '../../src/lib/gestures/features'
import type { Point } from '../../src/lib/gestures/pose'
import {
  isTrained,
  type Label,
  LABELS,
  MIN_SAMPLES,
  type Samples,
  SignClassifier,
  SignEngine,
  type SignEvent,
  type SignLabel,
  Vote,
} from '../../src/lib/gestures/signs'
import { route } from '../../src/lib/gestures/visual'
import { sanitizeSigns } from '../../src/store/gestures'

/* ───────────── manos inventadas ───────────── */

type Finger = 'up' | 'down'
interface HandSpec {
  /** índice, corazón, anular, meñique */
  fingers: [Finger, Finger, Finger, Finger]
  /** Abertura de los dedos estirados, en radianes desde la vertical. */
  spread?: number
  thumb?: 'in' | 'out'
}

/** Una mano de frente, muñeca abajo. Luego se mueve, escala y gira. */
function hand(spec: HandSpec, move = { x: 0, y: 0 }, scale = 1, turn = 0): Point[] {
  const p: Point[] = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }))
  p[0] = { x: 0.5, y: 0.8, z: 0 }
  const thumbOut = spec.thumb === 'out'
  p[1] = { x: 0.45, y: 0.78, z: 0 }
  p[2] = { x: 0.42, y: 0.75, z: 0 }
  p[3] = thumbOut ? { x: 0.38, y: 0.72, z: 0 } : { x: 0.44, y: 0.72, z: 0 }
  p[4] = thumbOut ? { x: 0.35, y: 0.69, z: 0 } : { x: 0.48, y: 0.71, z: 0 }
  const bases = [0.46, 0.49, 0.52, 0.55]
  const spread = spec.spread ?? 0
  let raised = 0
  spec.fingers.forEach((f, i) => {
    const mcp = 5 + i * 4
    const x = bases[i]!
    p[mcp] = { x, y: 0.7, z: 0 }
    if (f === 'up') {
      const a = (raised++ - 0.5) * spread
      const dx = Math.sin(a)
      const dy = -Math.cos(a)
      p[mcp + 1] = { x: x + dx * 0.04, y: 0.7 + dy * 0.04, z: 0 }
      p[mcp + 2] = { x: x + dx * 0.07, y: 0.7 + dy * 0.07, z: 0 }
      p[mcp + 3] = { x: x + dx * 0.09, y: 0.7 + dy * 0.09, z: 0 }
    } else {
      p[mcp + 1] = { x, y: 0.67, z: -0.01 }
      p[mcp + 2] = { x, y: 0.69, z: -0.03 }
      p[mcp + 3] = { x, y: 0.71, z: -0.02 }
    }
  })
  const c = Math.cos(turn)
  const s = Math.sin(turn)
  return p.map((q) => {
    const rx = q.x - 0.5
    const ry = q.y - 0.8
    return {
      x: 0.5 + (rx * c - ry * s) * scale + move.x,
      y: 0.8 + (rx * s + ry * c) * scale + move.y,
      z: (q.z ?? 0) * scale,
    }
  })
}

const SHAPES: Record<Label, HandSpec> = {
  j: { fingers: ['down', 'down', 'down', 'up'] },
  k: { fingers: ['up', 'up', 'down', 'down'], spread: 0.5, thumb: 'out' },
  d: { fingers: ['up', 'down', 'down', 'down'], thumb: 'in' },
  u: { fingers: ['up', 'up', 'down', 'down'], spread: 0 },
  w: { fingers: ['up', 'up', 'up', 'down'], spread: 0.45 },
  b: { fingers: ['up', 'up', 'up', 'up'], spread: 0 },
  v: { fingers: ['up', 'up', 'down', 'down'], spread: 0.6 },
  m: { fingers: ['down', 'down', 'down', 'down'], thumb: 'in' },
  rest: { fingers: ['up', 'down', 'down', 'up'], thumb: 'out' },
}

const jitter = (points: Point[], seed: number): Point[] =>
  points.map((q, i) => ({ ...q, x: q.x + Math.sin(seed * 7 + i) * 0.0015, y: q.y + Math.cos(seed * 5 + i) * 0.0015 }))

/** Rastro quieto, o el trazo de la J: el meñique baja y se curva. */
function trailFor(points: Point[], moving: boolean): Trail {
  const trail = new Trail()
  for (let i = 0; i <= 9; i++) {
    const k = i / 9
    const shift = moving ? { x: k > 0.6 ? (k - 0.6) * 0.15 : 0, y: Math.min(k, 0.6) * 0.12 } : { x: 0, y: 0 }
    trail.push(i * 66, points.map((q) => ({ ...q, x: q.x + shift.x, y: q.y + shift.y })))
  }
  return trail
}

const sample = (label: Label, seed: number, moving = label === 'j'): number[] => {
  const points = jitter(hand(SHAPES[label]), seed)
  return featuresOf({ points }, trailFor(points, moving))
}

function train(): Samples {
  const out: Samples = {}
  for (const label of LABELS) out[label] = Array.from({ length: MIN_SAMPLES }, (_, i) => sample(label, i))
  return out
}

const dist = (a: number[], b: number[]) => Math.hypot(...a.map((v, i) => v - b[i]!))

/* ───────────── medidas ───────────── */

describe('medidas de la mano', () => {
  test('no dependen de dónde esté la mano, de su tamaño ni de un giro pequeño', () => {
    const base = baseFeatures({ points: hand(SHAPES.b) })
    const moved = baseFeatures({ points: hand(SHAPES.b, { x: 0.2, y: -0.25 }, 1.5, (8 * Math.PI) / 180) })
    expect(dist(base, moved)).toBeLessThan(0.15)
  })

  test('U y V se separan', () => {
    const u = baseFeatures({ points: hand(SHAPES.u) })
    const v = baseFeatures({ points: hand(SHAPES.v) })
    expect(dist(u, v)).toBeGreaterThan(0.2)
  })

  test('el vector completo tiene el largo que se guarda', () => {
    expect(sample('b', 0)).toHaveLength(FEATURE_LENGTH)
  })

  test('el trazo de la J deja huella; quieta, ninguna', () => {
    const points = hand(SHAPES.j)
    expect(trailFor(points, false).motion().every((v) => v === 0)).toBe(true)
    expect(trailFor(points, true).motion().some((v) => Math.abs(v) > 0.1)).toBe(true)
    expect(trailFor(points, true).speed()).toBeGreaterThan(trailFor(points, false).speed())
  })
})

/* ───────────── clasificador ───────────── */

describe('SignClassifier', () => {
  const classifier = new SignClassifier(train())

  test('reconoce cada letra, aunque la mano esté en otro sitio y de otro tamaño', () => {
    for (const label of LABELS) {
      const points = jitter(hand(SHAPES[label], { x: 0.1, y: -0.1 }, 1.3), 99)
      const f = featuresOf({ points }, trailFor(points, label === 'j'))
      expect(classifier.classify(f).label).toBe(label)
    }
  })

  test('la J pide su trazo: la forma quieta no es J', () => {
    expect(classifier.classify(sample('j', 50, false)).label).not.toBe('j')
  })

  test('una letra quieta con la mano de paso no cuenta', () => {
    expect(classifier.classify(sample('b', 7), 5).label).toBe(null)
    expect(classifier.classify(sample('b', 7), 0).label).toBe('b')
  })

  test('si dos letras se parecen demasiado, duda y no contesta', () => {
    const same = train()
    same.v = same.u!.map((row) => [...row])
    const doubtful = new SignClassifier(same).classify(sample('u', 3))
    expect(doubtful.label).toBe(null)
    expect(doubtful.margin).toBeLessThan(1.25)
  })

  test('lo que no se parece a nada no es ninguna letra', () => {
    const weird = hand(SHAPES.b).map((q, i) => ({ ...q, x: q.x + (i % 3) * 0.06, y: q.y - (i % 2) * 0.08 }))
    expect(classifier.classify(featuresOf({ points: weird }, trailFor(weird, false))).label).toBe(null)
  })

  test('hacen falta todas las letras y el reposo', () => {
    const samples = train()
    expect(isTrained(samples)).toBe(true)
    delete samples.w
    expect(isTrained(samples)).toBe(false)
  })
})

/* ───────────── votación y disparo ───────────── */

describe('Vote', () => {
  test('un destello no gana; la mayoría sí', () => {
    const vote = new Vote()
    expect(vote.push('u')).toBe(null)
    expect(vote.push('v')).toBe(null)
    expect(vote.push('u')).toBe(null)
    expect(vote.push('u')).toBe('u')
    expect(vote.push(null)).toBe('u')
  })
})

function run(engine: SignEngine, frames: Array<SignLabel | null>, step = 66) {
  const events: SignEvent[] = []
  let last = engine.update(0, false, null)
  frames.forEach((label, i) => {
    last = engine.update((i + 1) * step, true, label)
    events.push(...last.events)
  })
  return { events, last }
}
const times = (n: number, value: SignLabel | null): Array<SignLabel | null> => Array.from({ length: n }, () => value)

describe('SignEngine', () => {
  test('D, U y V disparan una vez aunque se sostengan', () => {
    for (const key of ['d', 'u', 'v'] as const) {
      expect(run(new SignEngine(), times(20, key)).events).toEqual([{ type: 'key', key, repeat: false }])
    }
  })

  test('J, K, W y B repiten como una tecla', () => {
    for (const key of ['j', 'k', 'w', 'b'] as const) {
      const { events } = run(new SignEngine(), times(20, key))
      expect(events.length).toBeGreaterThan(3)
      expect(events.slice(1).every((e) => e.repeat)).toBe(true)
    }
  })

  test('M hay que sostenerla', () => {
    expect(run(new SignEngine(), times(4, 'm')).events).toEqual([])
    expect(run(new SignEngine(), times(20, 'm')).events).toHaveLength(1)
  })

  test('deshacer la letra rearma', () => {
    expect(run(new SignEngine(), [...times(4, 'v'), ...times(3, null), ...times(4, 'v')]).events).toHaveLength(2)
  })
})

/* ───────────── modo visual ───────────── */

describe('route', () => {
  test('modo normal', () => {
    expect(route('normal', 'j')).toEqual({ type: 'scroll', dir: 1 })
    expect(route('normal', 'k')).toEqual({ type: 'scroll', dir: -1 })
    expect(route('normal', 'd')).toEqual({ type: 'half', dir: 1 })
    expect(route('normal', 'u')).toEqual({ type: 'half', dir: -1 })
    expect(route('normal', 'w')).toEqual({ type: 'none' })
    expect(route('normal', 'b')).toEqual({ type: 'none' })
    expect(route('normal', 'v')).toEqual({ type: 'enter' })
    expect(route('normal', 'm')).toEqual({ type: 'markLine' })
  })

  test('modo visual', () => {
    expect(route('visual', 'j')).toEqual({ type: 'line', dir: 1 })
    expect(route('visual', 'k')).toEqual({ type: 'line', dir: -1 })
    expect(route('visual', 'd')).toEqual({ type: 'half', dir: 1 })
    expect(route('visual', 'w')).toEqual({ type: 'word', dir: 1 })
    expect(route('visual', 'b')).toEqual({ type: 'word', dir: -1 })
    expect(route('visual', 'v')).toEqual({ type: 'cancel' })
    expect(route('visual', 'm')).toEqual({ type: 'markSelection' })
  })
})

describe('nextWord', () => {
  const div = (text: string) => ({ textContent: text }) as unknown as HTMLElement
  const a = div('Hola mundo ')
  const b = div('  otra vez')
  const divs = [a, b]

  test('avanza dentro del renglón y salta al siguiente trozo', () => {
    expect(nextWord({ div: a, start: 0, end: 4 }, 1, divs)).toEqual({ div: a, start: 5, end: 10 })
    expect(nextWord({ div: a, start: 5, end: 10 }, 1, divs)).toEqual({ div: b, start: 2, end: 6 })
  })

  test('retrocede igual, y al principio del todo no hay más', () => {
    expect(nextWord({ div: b, start: 2, end: 6 }, -1, divs)).toEqual({ div: a, start: 5, end: 10 })
    expect(nextWord({ div: a, start: 0, end: 4 }, -1, divs)).toBe(null)
  })
})

/* ───────────── lo guardado ───────────── */

describe('sanitizeSigns', () => {
  test('ejemplos de un motor anterior se descartan y piden regrabar', () => {
    const old = sanitizeSigns({ samples: { j: [Array(40).fill(0.1)] }, snapshots: { j: 'data:image/jpeg;base64,AAA' } })
    expect(old.samples).toEqual({})
    expect(old.snapshots).toEqual({})
    expect(old.stale).toBe(true)
  })

  test('los válidos se quedan y lo que no es imagen local se descarta', () => {
    const clean = sanitizeSigns({
      samples: { w: [Array(FEATURE_LENGTH).fill(0.1), [1, 2]] },
      snapshots: { w: 'data:image/jpeg;base64,AAA', k: 'https://evil.example/x.png' },
    })
    expect(clean.samples.w).toHaveLength(1)
    expect(clean.snapshots).toEqual({ w: 'data:image/jpeg;base64,AAA' })
    expect(clean.stale).toBe(false)
  })
})
