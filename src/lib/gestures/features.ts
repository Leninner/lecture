import { handSize, type Point } from './pose'

/** Un fotograma de la mano: los puntos de la imagen (0–1, en espejo) y los
 *  mismos en 3D y en metros, centrados en la mano. Sin `world` se usa la
 *  imagen con su `z`, que basta para las pruebas. */
export interface HandSample {
  points: readonly Point[]
  world?: readonly Point[] | null
}

type V3 = [number, number, number]

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const len = (a: V3) => Math.hypot(a[0], a[1], a[2])
const unit = (a: V3): V3 => {
  const l = len(a) || 1
  return [a[0] / l, a[1] / l, a[2] / l]
}
const v3 = (p: Point): V3 => [p.x, p.y, p.z ?? 0]

/** Las articulaciones cuyo ángulo se mide: [anterior, articulación, siguiente]. */
const JOINTS: ReadonlyArray<readonly [number, number, number]> = [
  [0, 1, 2], [1, 2, 3], [2, 3, 4],
  [0, 5, 6], [5, 6, 7], [6, 7, 8],
  [0, 9, 10], [9, 10, 11], [10, 11, 12],
  [0, 13, 14], [13, 14, 15], [14, 15, 16],
  [0, 17, 18], [17, 18, 19], [18, 19, 20],
]

/** Separaciones entre puntas: las vecinas (lo que separa U de V) y del pulgar
 *  a cada una (dónde está el pulgar). */
const GAPS: ReadonlyArray<readonly [number, number]> = [
  [8, 12], [12, 16], [16, 20],
  [4, 8], [4, 12], [4, 16], [4, 20],
]

const MOTION_POINTS = 8
const MOTION_MS = 600

/** Peso de cada grupo de medidas. Cada grupo se divide además por la raíz de
 *  su tamaño para que ninguno mande solo por tener más números. */
const WEIGHT = { shape: 1, angles: 2, gaps: 2, orientation: 1.2, motion: 2.2 }

export const BASE_LENGTH = 60 + JOINTS.length + GAPS.length + 6
export const MOTION_LENGTH = MOTION_POINTS * 2
export const FEATURE_LENGTH = BASE_LENGTH + MOTION_LENGTH

const scaled = (values: number[], weight: number) => {
  const k = weight / Math.sqrt(values.length)
  return values.map((v) => v * k)
}

/** La mano como vector de medidas, ya ponderado: la distancia euclídea entre
 *  dos vectores es directamente lo distintas que son las dos manos.
 *
 *  - Forma: los 20 puntos en un marco propio de la mano (eje muñeca→corazón y
 *    normal de la palma) y en tamaños de mano. Da igual dónde esté la mano,
 *    lo grande que se vea o cuánto esté girada.
 *  - Ángulos: cuánto se dobla cada articulación.
 *  - Separaciones entre puntas.
 *  - Orientación: hacia dónde apuntan la mano y la palma respecto a la
 *    cámara. Es lo único que no se normaliza: hay letras que solo se
 *    distinguen por eso. */
export function baseFeatures(sample: HandSample): number[] {
  const src = sample.world && sample.world.length >= 21 ? sample.world : sample.points
  const p = src.map(v3)
  const wrist = p[0]!
  const up = sub(p[9]!, wrist)
  const size = len(up) || 1
  const u = unit(up)
  const n0 = unit(cross(sub(p[5]!, wrist), sub(p[17]!, wrist)))
  const x = unit(cross(u, n0))
  const n = cross(x, u)

  const shape: number[] = []
  for (let i = 1; i < 21; i++) {
    const d = sub(p[i]!, wrist)
    shape.push(dot(d, x) / size, dot(d, u) / size, dot(d, n) / size)
  }

  const angles = JOINTS.map(([a, j, b]) => {
    const va = unit(sub(p[a]!, p[j]!))
    const vb = unit(sub(p[b]!, p[j]!))
    return Math.acos(Math.min(1, Math.max(-1, dot(va, vb)))) / Math.PI
  })

  const gaps = GAPS.map(([a, b]) => len(sub(p[a]!, p[b]!)) / size)

  return [
    ...scaled(shape, WEIGHT.shape),
    ...scaled(angles, WEIGHT.angles),
    ...scaled(gaps, WEIGHT.gaps),
    ...scaled([...u, ...n0], WEIGHT.orientation),
  ]
}

/** El rastro reciente de la mano: lo que distingue la J, que se dibuja en el
 *  aire, y lo que dice si la mano está quieta. */
export class Trail {
  private items: Array<{ t: number; x: number; y: number; px: number; py: number; size: number }> = []

  push(t: number, points: readonly Point[]): void {
    const tip = points[20]!
    const palm = points[9]!
    this.items.push({ t, x: tip.x, y: tip.y, px: palm.x, py: palm.y, size: handSize(points) || 1 })
    while (this.items.length > 0 && t - this.items[0]!.t > MOTION_MS) this.items.shift()
  }

  reset(): void {
    this.items = []
  }

  /** El trazo de la punta del meñique, remuestreado a 8 puntos y relativo a
   *  donde empezó, en tamaños de mano. Quieta, todo ceros. */
  motion(): number[] {
    const out: number[] = []
    const first = this.items[0]
    const last = this.items[this.items.length - 1]
    if (!first || !last || last.t === first.t) return new Array(MOTION_LENGTH).fill(0)
    const size = last.size
    let j = 0
    for (let i = 0; i < MOTION_POINTS; i++) {
      const t = first.t + ((last.t - first.t) * i) / (MOTION_POINTS - 1)
      while (j < this.items.length - 2 && this.items[j + 1]!.t < t) j++
      const a = this.items[j]!
      const b = this.items[Math.min(j + 1, this.items.length - 1)]!
      const k = b.t === a.t ? 0 : (t - a.t) / (b.t - a.t)
      out.push((a.x + (b.x - a.x) * k - first.x) / size, (a.y + (b.y - a.y) * k - first.y) / size)
    }
    return scaled(out, WEIGHT.motion)
  }

  /** Velocidad de la palma en los últimos 200 ms, en tamaños de mano por
   *  segundo. */
  speed(): number {
    const last = this.items[this.items.length - 1]
    if (!last) return 0
    const from = this.items.find((s) => last.t - s.t <= 200)
    if (!from || from === last) return 0
    const d = Math.hypot(last.px - from.px, last.py - from.py) / last.size
    return d / ((last.t - from.t) / 1000)
  }
}

/** El vector completo: medidas de la forma más el trazo reciente. */
export function featuresOf(sample: HandSample, trail: Trail): number[] {
  return [...baseFeatures(sample), ...trail.motion()]
}
