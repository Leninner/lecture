import { create } from 'zustand'

const KEY = 'lecture-xi.cursor'

/** Cómo se pinta el puntero dentro del lector. «Normal» (`system`) deja el
 *  del sistema operativo. */
export type PointerStyle = 'system' | 'classic' | 'contrast' | 'accent' | 'invert'

/** Lo que acompaña al renglón que se está leyendo. */
export type ReadingAid = 'none' | 'ruler' | 'focus' | 'lantern'

export type RulerStyle = 'band' | 'line'
export type FocusLines = 1 | 3 | 5

export interface CursorPrefs {
  pointer: PointerStyle
  /** Factor sobre los 24 px de base, de 1 a 3. */
  size: number
  halo: boolean
  /** Sacudir el ratón o pulsar y soltar Ctrl hace crecer el puntero un momento. */
  locate: boolean
  aid: ReadingAid
  rulerStyle: RulerStyle
  focusLines: FocusLines
  lanternRadius: number
  /** Al pasar pantalla se marca un momento el renglón que estaba al pie. */
  advanceMark: boolean
  /** La última ayuda encendida: es la que vuelve al pulsar `L`. */
  lastAid: Exclude<ReadingAid, 'none'>
}

export const SIZE_MIN = 1
export const SIZE_MAX = 3
export const RADIUS_MIN = 70
export const RADIUS_MAX = 220

/** Nadie nota nada hasta que lo pide, salvo dos cosas que no estorban:
 *  localizar —solo actúa si lo buscas— y la marca de avance. */
export const CURSOR_DEFAULTS: CursorPrefs = {
  pointer: 'system',
  size: 1.5,
  halo: false,
  locate: true,
  aid: 'none',
  rulerStyle: 'band',
  focusLines: 3,
  lanternRadius: 120,
  advanceMark: true,
  lastAid: 'ruler',
}

const POINTERS: readonly PointerStyle[] = ['system', 'classic', 'contrast', 'accent', 'invert']
const AIDS: readonly ReadingAid[] = ['none', 'ruler', 'focus', 'lantern']

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const pick = <T>(list: readonly T[], value: unknown, fallback: T): T =>
  list.includes(value as T) ? (value as T) : fallback
const num = (value: unknown, min: number, max: number, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? clamp(value, min, max) : fallback
const bool = (value: unknown, fallback: boolean): boolean =>
  typeof value === 'boolean' ? value : fallback

/** Lo guardado pasa por aquí antes de usarse: una versión vieja o un valor
 *  tocado a mano no pueden dejar el lector con un puntero imposible. */
export function sanitizeCursorPrefs(raw: unknown): CursorPrefs {
  const d = CURSOR_DEFAULTS
  if (!raw || typeof raw !== 'object') return { ...d }
  const v = raw as Record<string, unknown>
  const aid = pick(AIDS, v.aid, d.aid)
  return {
    pointer: pick(POINTERS, v.pointer, d.pointer),
    size: num(v.size, SIZE_MIN, SIZE_MAX, d.size),
    halo: bool(v.halo, d.halo),
    locate: bool(v.locate, d.locate),
    aid,
    rulerStyle: pick<RulerStyle>(['band', 'line'], v.rulerStyle, d.rulerStyle),
    focusLines: pick<FocusLines>([1, 3, 5], v.focusLines, d.focusLines),
    lanternRadius: num(v.lanternRadius, RADIUS_MIN, RADIUS_MAX, d.lanternRadius),
    advanceMark: bool(v.advanceMark, d.advanceMark),
    lastAid: pick(['ruler', 'focus', 'lantern'] as const, v.lastAid, aid === 'none' ? d.lastAid : aid),
  }
}

function readStored(): CursorPrefs {
  try {
    const raw = localStorage.getItem(KEY)
    return raw === null ? { ...CURSOR_DEFAULTS } : sanitizeCursorPrefs(JSON.parse(raw))
  } catch {
    return { ...CURSOR_DEFAULTS }
  }
}

interface CursorStore extends CursorPrefs {
  /** Multiplicador pasajero mientras dura «localizar». No se guarda. */
  boost: number
  setPrefs: (patch: Partial<CursorPrefs>) => void
  /** Apaga la ayuda de lectura o devuelve la última que hubo. */
  toggleAid: () => void
  setBoost: (boost: number) => void
}

const prefsOf = (s: CursorStore): CursorPrefs => ({
  pointer: s.pointer,
  size: s.size,
  halo: s.halo,
  locate: s.locate,
  aid: s.aid,
  rulerStyle: s.rulerStyle,
  focusLines: s.focusLines,
  lanternRadius: s.lanternRadius,
  advanceMark: s.advanceMark,
  lastAid: s.lastAid,
})

/** Mismo patrón que el tema y la disposición: `localStorage`, valores
 *  validados al leer y fallo silencioso si el almacenamiento está bloqueado. */
export const useCursorPrefs = create<CursorStore>()((set, get) => {
  const persist = (patch: Partial<CursorPrefs>) => {
    const merged = { ...prefsOf(get()), ...patch }
    if (merged.aid !== 'none') merged.lastAid = merged.aid
    const next = sanitizeCursorPrefs(merged)
    try {
      localStorage.setItem(KEY, JSON.stringify(next))
    } catch {
      // Storage bloqueado: el cursor vale para esta sesión y ya.
    }
    set(next)
  }

  return {
    ...readStored(),
    boost: 1,
    setPrefs: persist,
    toggleAid: () => {
      const { aid, lastAid } = get()
      persist({ aid: aid === 'none' ? lastAid : 'none' })
    },
    setBoost: (boost) => set({ boost }),
  }
})

export const POINTER_OPTIONS: ReadonlyArray<{ value: PointerStyle; label: string }> = [
  { value: 'system', label: 'Normal' },
  { value: 'classic', label: 'Clásico' },
  { value: 'contrast', label: 'Contraste' },
  { value: 'accent', label: 'Acento' },
  { value: 'invert', label: 'Invertido' },
]

export const AID_OPTIONS: ReadonlyArray<{ value: ReadingAid; label: string }> = [
  { value: 'none', label: 'Ninguna' },
  { value: 'ruler', label: 'Regla' },
  { value: 'focus', label: 'Foco' },
  { value: 'lantern', label: 'Linterna' },
]

export const RULER_OPTIONS: ReadonlyArray<{ value: RulerStyle; label: string }> = [
  { value: 'band', label: 'Banda' },
  { value: 'line', label: 'Línea guía' },
]

export const FOCUS_OPTIONS: ReadonlyArray<{ value: `${FocusLines}`; label: string }> = [
  { value: '1', label: '1 renglón' },
  { value: '3', label: '3 renglones' },
  { value: '5', label: '5 renglones' },
]
