import { create } from 'zustand'

const KEY = 'lecture-xi.text-size'

/** En rem. El mínimo es el tamaño que había antes de que fuera configurable. */
export const TEXT_SIZE_MIN = 0.875
export const TEXT_SIZE_MAX = 1.5
export const TEXT_SIZE_STEP = 0.0625
export const TEXT_SIZE_DEFAULT = 1

const sanitize = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.min(TEXT_SIZE_MAX, Math.max(TEXT_SIZE_MIN, value))
    : TEXT_SIZE_DEFAULT

function readStored(): number {
  try {
    return sanitize(JSON.parse(localStorage.getItem(KEY) ?? 'null'))
  } catch {
    return TEXT_SIZE_DEFAULT
  }
}

/** El CSS solo mira `--read-size` en <html>: de ahí cuelgan la traducción, la
 *  cita y la nota de las anotaciones, cada una con su proporción. */
function paint(size: number): void {
  document.documentElement.style.setProperty('--read-size', `${size}rem`)
}

interface TextSizeStore {
  size: number
  setSize: (size: number) => void
}

/** Tamaño del texto que se lee fuera de la página: traducciones y anotaciones.
 *  Mismo patrón que el tema: `localStorage` y fallo silencioso. */
export const useTextSize = create<TextSizeStore>()((set) => ({
  size: readStored(),
  setSize: (value) => {
    const size = sanitize(value)
    try {
      localStorage.setItem(KEY, JSON.stringify(size))
    } catch {
      // Storage bloqueado: vale para esta sesión y ya.
    }
    paint(size)
    set({ size })
  },
}))

paint(useTextSize.getState().size)
