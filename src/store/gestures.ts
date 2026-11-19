import { create } from 'zustand'
import { isSample, isTrained, type Label, LABELS, type SignLabel, type Samples } from '../lib/gestures/signs'
import type { HandLabel, TrackerError } from '../lib/gestures/tracker'

const KEY = 'lecture-xi.gestures'
const SIGNS_KEY = 'lecture-xi.signs'

export type AutoOff = 0 | 5 | 15 | 30

export interface GesturePrefs {
  /** Multiplicador del paso de J y K, de 0.4 a 2.5. */
  speed: number
  /** Miniatura de la cámara en el indicador. Ayuda a encuadrar la mano. */
  preview: boolean
  /** Minutos sin gestos antes de apagar la cámara; 0 es nunca. */
  autoOff: AutoOff
}

export const SPEED_MIN = 0.4
export const SPEED_MAX = 2.5

export const GESTURE_DEFAULTS: GesturePrefs = {
  speed: 1,
  preview: false,
  autoOff: 15,
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

export function sanitizeGesturePrefs(raw: unknown): GesturePrefs {
  const d = GESTURE_DEFAULTS
  if (!raw || typeof raw !== 'object') return { ...d }
  const v = raw as Record<string, unknown>
  return {
    speed:
      typeof v.speed === 'number' && Number.isFinite(v.speed)
        ? clamp(v.speed, SPEED_MIN, SPEED_MAX)
        : d.speed,
    preview: typeof v.preview === 'boolean' ? v.preview : d.preview,
    autoOff: ([0, 5, 15, 30] as const).includes(v.autoOff as AutoOff) ? (v.autoOff as AutoOff) : d.autoOff,
  }
}

function readStored(): GesturePrefs {
  try {
    const raw = localStorage.getItem(KEY)
    return raw === null ? { ...GESTURE_DEFAULTS } : sanitizeGesturePrefs(JSON.parse(raw))
  } catch {
    return { ...GESTURE_DEFAULTS }
  }
}

/** Lo grabado en la bienvenida: los ejemplos de cada letra y una foto de la
 *  mano haciéndola, que luego sirve de referencia. */
interface SignStore {
  samples: Samples
  snapshots: Partial<Record<Label, string>>
  /** Había ejemplos guardados pero de un motor anterior: hay que regrabar. */
  stale: boolean
  /** La mano con la que se grabó, tal como la nombra MediaPipe. Solo esa
   *  cuenta; la otra se ignora aunque sea la única a la vista. */
  handLabel: HandLabel | null
}

export function sanitizeSigns(raw: unknown): SignStore {
  const empty: SignStore = { samples: {}, snapshots: {}, stale: false, handLabel: null }
  if (!raw || typeof raw !== 'object') return empty
  const v = raw as Record<string, unknown>
  const samples: Samples = {}
  const snapshots: Partial<Record<Label, string>> = {}
  const s = (v.samples ?? {}) as Record<string, unknown>
  const p = (v.snapshots ?? {}) as Record<string, unknown>
  let dropped = 0
  for (const label of LABELS) {
    const list = s[label]
    if (Array.isArray(list)) {
      const kept = list.filter(isSample)
      dropped += list.length - kept.length
      if (kept.length > 0) samples[label] = kept
    }
    const shot = p[label]
    if (typeof shot === 'string' && shot.startsWith('data:image/')) snapshots[label] = shot
  }
  // Ejemplos de otro motor no valen ni a medias: se empieza de cero.
  const stale = dropped > 0 && Object.keys(samples).length === 0
  const handLabel = v.handLabel === 'Left' || v.handLabel === 'Right' ? v.handLabel : null
  return { samples, snapshots: stale ? {} : snapshots, stale, handLabel: stale ? null : handLabel }
}

function readSigns(): SignStore {
  try {
    const raw = localStorage.getItem(SIGNS_KEY)
    return raw === null ? sanitizeSigns(null) : sanitizeSigns(JSON.parse(raw))
  } catch {
    return sanitizeSigns(null)
  }
}

function writeSigns(value: SignStore): void {
  try {
    localStorage.setItem(
      SIGNS_KEY,
      JSON.stringify({ samples: value.samples, snapshots: value.snapshots, handLabel: value.handLabel }),
    )
  } catch {
    // Storage lleno o bloqueado: vale para esta sesión.
  }
}

/** Tres decimales sobran para una mano y la cuarta parte de espacio. */
const round = (v: number[]) => v.map((n) => Math.round(n * 1000) / 1000)

export type GestureStatus = 'off' | 'loading' | 'on' | 'error'

/** Cuánto dura el aviso de lo que acaba de hacer un gesto. */
const FLASH_MS = 1800
let flashTimer = 0

/** Lo último que hizo un gesto, para confirmarlo en el indicador. */
export interface GestureFlash {
  text: string
  nonce: number
}

interface GestureStore extends GesturePrefs, SignStore {
  /** Encendido a propósito. No se guarda: la cámara nunca arranca sola al
   *  abrir un documento, siempre la pide quien lee. */
  active: boolean
  status: GestureStatus
  error: TrackerError | null
  stream: MediaStream | null
  hand: boolean
  sign: SignLabel | null
  holding: SignLabel | null
  progress: number
  flash: GestureFlash | null
  /** La bienvenida abierta. Mientras lo está, ella es dueña de la cámara. */
  onboarding: boolean
  /** Modo visual de nvim en curso. */
  visual: boolean
  /** Dónde abre la bienvenida: desde el principio o directo en la práctica. */
  onboardingStart: 'welcome' | 'practice'

  setPrefs: (patch: Partial<GesturePrefs>) => void
  toggle: (on?: boolean) => void
  say: (text: string) => void
  openOnboarding: (start?: 'welcome' | 'practice') => void
  closeOnboarding: (start?: boolean) => void
  record: (label: Label, samples: number[][], snapshot: string | null, hand: HandLabel | null) => void
}

const prefsOf = (s: GestureStore): GesturePrefs => ({
  speed: s.speed,
  preview: s.preview,
  autoOff: s.autoOff,
})

const IDLE = { stream: null, hand: false, sign: null, holding: null, progress: 0, visual: false } as const

export const useGestures = create<GestureStore>()((set, get) => ({
  ...readStored(),
  ...readSigns(),
  active: false,
  status: 'off',
  error: null,
  ...IDLE,
  flash: null,
  onboarding: false,
  onboardingStart: 'welcome',

  setPrefs: (patch) => {
    const next = sanitizeGesturePrefs({ ...prefsOf(get()), ...patch })
    try {
      localStorage.setItem(KEY, JSON.stringify(next))
    } catch {
      // Storage bloqueado: vale para esta sesión.
    }
    set(next)
  },

  toggle: (on) => {
    const active = on ?? !get().active
    // Sin letras grabadas no hay nada que reconocer: primero la bienvenida.
    if (active && !isTrained(get().samples)) {
      set({ onboarding: true, error: null })
      return
    }
    set(active ? { active, error: null } : { active, status: 'off', ...IDLE })
  },

  say: (text) => {
    set((s) => ({ flash: { text, nonce: (s.flash?.nonce ?? 0) + 1 } }))
    window.clearTimeout(flashTimer)
    flashTimer = window.setTimeout(() => set({ flash: null }), FLASH_MS)
  },

  openOnboarding: (start = 'welcome') =>
    set({
      onboarding: true,
      // Practicar solo tiene sentido con las letras ya grabadas.
      onboardingStart: start === 'practice' && isTrained(get().samples) ? 'practice' : 'welcome',
      active: false,
      status: 'off',
      error: null,
      ...IDLE,
    }),

  closeOnboarding: (start = false) => {
    set({ onboarding: false })
    if (start && isTrained(get().samples)) set({ active: true, error: null })
  },

  record: (label, samples, snapshot, hand) => {
    const s = get()
    const next: SignStore = {
      samples: { ...s.samples, [label]: samples.map(round) },
      snapshots: snapshot ? { ...s.snapshots, [label]: snapshot } : s.snapshots,
      stale: false,
      // La primera grabación fija la mano; las siguientes la confirman.
      handLabel: hand ?? s.handLabel,
    }
    writeSigns(next)
    set(next)
  },
}))

export const AUTO_OFF_OPTIONS: ReadonlyArray<{ value: `${AutoOff}`; label: string }> = [
  { value: '5', label: '5 min' },
  { value: '15', label: '15 min' },
  { value: '30', label: '30 min' },
  { value: '0', label: 'Nunca' },
]

export const ERROR_TEXT: Record<TrackerError, string> = {
  denied: 'No hay permiso para usar la cámara. Actívalo en el candado de la barra de direcciones.',
  nocamera: 'No se encontró ninguna cámara disponible.',
  unsupported: 'Este navegador no deja usar la cámara.',
  model: 'No se pudo cargar el modelo de manos. Vuelve a intentarlo con conexión una vez.',
}
