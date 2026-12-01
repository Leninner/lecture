import { create } from 'zustand'

const KEY = 'lecture-xi.night'

export const WARMTH_MIN = 0.1
export const WARMTH_MAX = 0.6
export const WARMTH_DEFAULT = 0.25

export const DIM_MAX = 0.7

/** Dos velos sobre toda la app, independientes del tema y entre sí:
 *  - Tono cálido: ámbar en `multiply`. Es una cuestión de comodidad; no hay
 *    evidencia sólida de que filtrar azul alivie la vista ni mejore el sueño.
 *  - Atenuar: negro translúcido que baja el brillo por debajo del mínimo del
 *    sistema. Bajar la luminancia es lo que más respaldo tiene para leer de
 *    noche, y en modo oscuro es lo único que se nota.
 *  El CSS solo mira `data-warm`, `data-dim` y sus variables en <html>. */
export interface NightPrefs {
  warm: boolean
  warmth: number
  /** Opacidad del velo oscuro; 0 es apagado. */
  dim: number
}

const DEFAULTS: NightPrefs = { warm: false, warmth: WARMTH_DEFAULT, dim: 0 }

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const num = (value: unknown, min: number, max: number, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? clamp(value, min, max) : fallback

function sanitize(raw: unknown): NightPrefs {
  if (!raw || typeof raw !== 'object') return { ...DEFAULTS }
  const v = raw as Record<string, unknown>
  return {
    warm: v.warm === true,
    warmth: num(v.warmth, WARMTH_MIN, WARMTH_MAX, DEFAULTS.warmth),
    dim: num(v.dim, 0, DIM_MAX, DEFAULTS.dim),
  }
}

function readStored(): NightPrefs {
  try {
    return sanitize(JSON.parse(localStorage.getItem(KEY) ?? 'null'))
  } catch {
    return { ...DEFAULTS }
  }
}

function paint({ warm, warmth, dim }: NightPrefs): void {
  const root = document.documentElement
  if (warm) root.dataset.warm = ''
  else delete root.dataset.warm
  if (dim > 0) root.dataset.dim = ''
  else delete root.dataset.dim
  root.style.setProperty('--night-warmth', String(warmth))
  root.style.setProperty('--night-dim', String(dim))
}

interface NightStore extends NightPrefs {
  setNight: (patch: Partial<NightPrefs>) => void
  toggleWarm: () => void
}

export const useNight = create<NightStore>()((set, get) => {
  const persist = (patch: Partial<NightPrefs>) => {
    const { warm, warmth, dim } = get()
    const next = sanitize({ warm, warmth, dim, ...patch })
    try {
      localStorage.setItem(KEY, JSON.stringify(next))
    } catch {
      // Storage bloqueado: vale para esta sesión y ya.
    }
    paint(next)
    set(next)
  }
  return {
    ...readStored(),
    setNight: persist,
    toggleWarm: () => persist({ warm: !get().warm }),
  }
})

paint(useNight.getState())
