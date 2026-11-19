import { FEATURE_LENGTH } from './features'

/** Las letras del alfabeto manual de LSEC que mueven el lector. Cada una es
 *  la tecla de nvim que hace lo mismo, y significa lo mismo en cualquier
 *  modo: así se practican las dos cosas sin aprender atajos que no existen. */
export type SignLabel = 'j' | 'k' | 'd' | 'u' | 'w' | 'b' | 'v' | 'm'
/** `rest` es la mano haciendo cualquier otra cosa. Sin ejemplos de «nada» el
 *  vecino más cercano siempre sería alguna letra. */
export type Label = SignLabel | 'rest'

export const SIGN_LABELS: readonly SignLabel[] = ['j', 'k', 'd', 'u', 'w', 'b', 'v', 'm']
export const LABELS: readonly Label[] = [...SIGN_LABELS, 'rest']

/** Cómo dispara cada letra mientras se sostiene:
 *  - `repeat`: al aparecer y luego en ráfaga, como mantener la tecla.
 *  - `once`: una vez; hay que deshacer la seña para repetir.
 *  - `hold`: hay que sostenerla un momento; evita marcar sin querer. */
export type Trigger = 'repeat' | 'once' | 'hold'

export interface SignInfo {
  label: SignLabel
  /** La tecla de nvim, tal cual se escribe. */
  vim: string
  /** Qué hace en modo normal; `null` si nada. */
  action: string | null
  /** Qué hace en modo visual, si cambia. */
  visual?: string
  trigger: Trigger
  /** Se dibuja en el aire: es lo único que puede moverse al hacerla. */
  moving?: boolean
}

export const SIGNS: Record<SignLabel, SignInfo> = {
  j: { label: 'j', vim: 'j', action: 'Bajar', visual: 'Renglón abajo', trigger: 'repeat', moving: true },
  k: { label: 'k', vim: 'k', action: 'Subir', visual: 'Renglón arriba', trigger: 'repeat' },
  d: { label: 'd', vim: 'Ctrl-d', action: 'Media pantalla abajo', trigger: 'once' },
  u: { label: 'u', vim: 'Ctrl-u', action: 'Media pantalla arriba', trigger: 'once' },
  w: { label: 'w', vim: 'w', action: null, visual: 'Palabra siguiente', trigger: 'repeat' },
  b: { label: 'b', vim: 'b', action: null, visual: 'Palabra anterior', trigger: 'repeat' },
  v: { label: 'v', vim: 'v', action: 'Modo visual', visual: 'Cancelar', trigger: 'once' },
  m: { label: 'm', vim: 'm', action: 'Marcar renglón', visual: 'Marcar y salir', trigger: 'hold' },
}

/** Qué hace la letra en el modo dado, para mostrarlo. */
export const actionOf = (label: SignLabel, visual: boolean): string | null =>
  visual ? (SIGNS[label].visual ?? SIGNS[label].action) : SIGNS[label].action

/** La ilustración oficial de la letra: Glosario Básico de Lengua de Señas
 *  Ecuatoriana (Vicepresidencia del Ecuador y FENASEC), alfabeto
 *  dactilográfico, pág. 22. Fondo blanco: va siempre sobre una tesela blanca
 *  para que se vea igual en el tema oscuro. */
export const signImage = (label: SignLabel): string => new URL(`signs/${label}.webp`, document.baseURI).href

export const SIGN_CREDIT = 'Ilustraciones: Glosario Básico de LSEC · Vicepresidencia del Ecuador y FENASEC'

function distance(a: readonly number[], b: readonly number[]): number {
  let sum = 0
  for (let i = 0; i < a.length; i++) {
    const d = a[i]! - b[i]!
    sum += d * d
  }
  return Math.sqrt(sum)
}

export type Samples = Partial<Record<Label, number[][]>>

/** Ejemplos por letra para dar el modelo por bueno: dos tomas de ~25. */
export const MIN_SAMPLES = 30
export const TAKES = 2

export const isSample = (row: unknown): row is number[] =>
  Array.isArray(row) && row.length === FEATURE_LENGTH && row.every((n) => typeof n === 'number' && Number.isFinite(n))

export function isTrained(samples: Samples): boolean {
  return LABELS.every((l) => (samples[l]?.length ?? 0) >= MIN_SAMPLES)
}

/** Variaciones de un ejemplo con un poco de ruido: suaviza las fronteras sin
 *  tener que grabar más. Las medidas ya no dependen de la escala ni del giro,
 *  así que basta con el ruido. Determinista, para que las pruebas lo sean. */
export function augment(v: readonly number[], copies = 3, amount = 0.012): number[][] {
  const out: number[][] = []
  for (let c = 1; c <= copies; c++) out.push(v.map((x, i) => x + Math.sin(c * 12.9898 + i * 78.233) * amount))
  return out
}

export interface Classification {
  label: Label | null
  /** Distancia al ejemplo más cercano. */
  distance: number
  /** Votos de la mejor letra entre los de la segunda. Infinito si no hay
   *  segunda. Por debajo de `minMargin`, duda: no se da ninguna. */
  margin: number
}

export interface ClassifierOptions {
  k: number
  minMargin: number
  /** Más rápido que esto (tamaños de mano por segundo), una letra quieta no
   *  cuenta: la mano está de paso. */
  maxStillSpeed: number
}

export const CLASSIFIER_DEFAULTS: ClassifierOptions = { k: 7, minMargin: 1.25, maxStillSpeed: 2.2 }

/** Vecinos más cercanos sobre los ejemplos grabados, con su aumentación. Con
 *  unos cientos de ejemplos es instantáneo, no necesita entrenamiento y se
 *  adapta a la mano, la cámara y la luz de quien lo grabó. Si duda, no
 *  contesta: mejor no hacer nada que hacer lo que no se pidió. */
export class SignClassifier {
  private readonly items: Array<{ label: Label; v: number[] }> = []
  private readonly options: ClassifierOptions
  /** Más lejos que esto de todo ejemplo no es ninguna letra. Sale de lo que se
   *  separan entre sí los ejemplos de una misma letra. */
  readonly radius: number

  constructor(samples: Samples, options: Partial<ClassifierOptions> = {}) {
    this.options = { ...CLASSIFIER_DEFAULTS, ...options }
    const real: Array<{ label: Label; v: number[] }> = []
    for (const label of LABELS) for (const v of samples[label] ?? []) real.push({ label, v })

    const spreads: number[] = []
    for (const a of real) {
      let best = Infinity
      for (const b of real) {
        if (a === b || a.label !== b.label) continue
        best = Math.min(best, distance(a.v, b.v))
      }
      if (Number.isFinite(best)) spreads.push(best)
    }
    spreads.sort((a, b) => a - b)
    const p90 = spreads[Math.floor(spreads.length * 0.9)] ?? 0.1
    this.radius = Math.max(0.25, p90 * 3)

    for (const item of real) {
      this.items.push(item)
      for (const v of augment(item.v)) this.items.push({ label: item.label, v })
    }
  }

  classify(features: readonly number[], speed = 0): Classification {
    if (this.items.length === 0) return { label: null, distance: Infinity, margin: 0 }
    const near = this.items
      .map((item) => ({ label: item.label, d: distance(features, item.v) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, this.options.k)
    const nearest = near[0]!.d
    const votes = new Map<Label, number>()
    for (const n of near) votes.set(n.label, (votes.get(n.label) ?? 0) + 1 / (n.d + 0.02))
    const ranked = [...votes.entries()].sort((a, b) => b[1] - a[1])
    const [best, top] = ranked[0]!
    const margin = ranked[1] ? top / ranked[1][1] : Infinity
    const result = { distance: nearest, margin }

    if (nearest > this.radius || margin < this.options.minMargin) return { label: null, ...result }
    const moving = best !== 'rest' && SIGNS[best].moving
    if (!moving && best !== 'rest' && speed > this.options.maxStillSpeed) return { label: null, ...result }
    return { label: best, ...result }
  }
}

/** Votación en el tiempo: la letra que gana la mayoría de los últimos
 *  fotogramas. Un fotograma raro en medio de una letra no la corta, y un
 *  destello de otra letra no la dispara. */
export class Vote {
  private window: Array<Label | null> = []
  private readonly size: number
  private readonly quorum: number

  constructor(size = 5, quorum = 3) {
    this.size = size
    this.quorum = quorum
  }

  push(label: Label | null): Label | null {
    this.window.push(label)
    if (this.window.length > this.size) this.window.shift()
    const counts = new Map<Label, number>()
    for (const l of this.window) if (l) counts.set(l, (counts.get(l) ?? 0) + 1)
    for (const [l, n] of counts) if (n >= this.quorum) return l
    return null
  }

  reset(): void {
    this.window = []
  }
}

export type SignEvent = { type: 'key'; key: SignLabel; repeat: boolean }

export interface SignOutput {
  /** La letra estable, la que cuenta. */
  sign: SignLabel | null
  hand: boolean
  /** Letra de las que se sostienen, y cuánto le falta (0–1). */
  holding: SignLabel | null
  progress: number
  events: SignEvent[]
}

export interface SignEngineConfig {
  /** Fotogramas seguidos con la misma letra (ya votada) para darla por buena. */
  stableFrames: number
  repeatDelay: number
  repeatEvery: number
  hold: number
}

export const SIGN_ENGINE_DEFAULTS: SignEngineConfig = {
  stableFrames: 2,
  repeatDelay: 450,
  repeatEvery: 180,
  hold: 500,
}

/** De letras por fotograma a pulsaciones. Una máquina de estados pura: se
 *  prueba con secuencias inventadas. */
export class SignEngine {
  private readonly config: SignEngineConfig
  private candidate: SignLabel | null = null
  private streak = 0
  private stable: SignLabel | null = null
  private since = 0
  private lastFire = 0
  private fired = false

  constructor(config: Partial<SignEngineConfig> = {}) {
    this.config = { ...SIGN_ENGINE_DEFAULTS, ...config }
  }

  reset(): void {
    this.candidate = null
    this.streak = 0
    this.stable = null
    this.fired = false
  }

  update(t: number, hand: boolean, label: SignLabel | null): SignOutput {
    const c = this.config
    const events: SignEvent[] = []
    const out = (holding: SignLabel | null = null, progress = 0): SignOutput => ({
      sign: this.stable,
      hand,
      holding,
      progress,
      events,
    })

    if (!hand) {
      this.reset()
      return out()
    }

    if (label === this.candidate) this.streak++
    else {
      this.candidate = label
      this.streak = 1
    }
    if (this.streak >= c.stableFrames && this.candidate !== this.stable) {
      this.stable = this.candidate
      this.since = t
      this.fired = false
    }

    const sign = this.stable
    if (!sign) return out()
    const fire = (repeat: boolean) => {
      events.push({ type: 'key', key: sign, repeat })
      this.fired = true
      this.lastFire = t
    }

    switch (SIGNS[sign].trigger) {
      case 'once':
        if (!this.fired) fire(false)
        return out()
      case 'repeat':
        if (!this.fired) fire(false)
        else if (t - this.since >= c.repeatDelay && t - this.lastFire >= c.repeatEvery) fire(true)
        return out()
      case 'hold': {
        if (this.fired) return out()
        const progress = Math.min(1, (t - this.since) / c.hold)
        if (progress >= 1) {
          fire(false)
          return out()
        }
        return out(sign, progress)
      }
    }
  }
}
