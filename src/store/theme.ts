import { create } from 'zustand'

export type ThemePref = 'system' | 'light' | 'dark'
export type ThemeMode = 'light' | 'dark'

/** La paleta es otra cosa que el tema: «claro u oscuro» decide si la hoja es
 *  blanca o gris, y la paleta decide de qué color son los grises. Se guardan
 *  y se pintan por separado para poder combinarlas las cuatro maneras. */
export type PalettePref = 'papel' | 'nieve'

const KEY = 'lecture-xi.theme'
const PALETTE_KEY = 'lecture-xi.palette'

const darkQuery = (): MediaQueryList => window.matchMedia('(prefers-color-scheme: dark)')

function readStored(): ThemePref {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'light' || v === 'dark' || v === 'system' ? v : 'system'
  } catch {
    return 'system'
  }
}

const resolve = (pref: ThemePref): ThemeMode =>
  pref === 'system' ? (darkQuery().matches ? 'dark' : 'light') : pref

function readStoredPalette(): PalettePref {
  try {
    return localStorage.getItem(PALETTE_KEY) === 'nieve' ? 'nieve' : 'papel'
  } catch {
    return 'papel'
  }
}

/** Única fuente de verdad del tema en el DOM: el CSS solo mira data-theme. */
function paint(mode: ThemeMode): void {
  document.documentElement.dataset.theme = mode
}

function paintPalette(palette: PalettePref): void {
  document.documentElement.dataset.palette = palette
}

interface ThemeStore {
  pref: ThemePref
  mode: ThemeMode
  palette: PalettePref
  setPref: (pref: ThemePref) => void
  setPalette: (palette: PalettePref) => void
}

const initialPref = readStored()

export const useTheme = create<ThemeStore>()((set) => ({
  pref: initialPref,
  mode: resolve(initialPref),
  palette: readStoredPalette(),
  setPref: (pref) => {
    try {
      localStorage.setItem(KEY, pref)
    } catch {
      // Storage bloqueado: el tema vale para esta sesión y ya.
    }
    const mode = resolve(pref)
    paint(mode)
    set({ pref, mode })
  },
  setPalette: (palette) => {
    try {
      localStorage.setItem(PALETTE_KEY, palette)
    } catch {
      // Storage bloqueado: la paleta vale para esta sesión y ya.
    }
    paintPalette(palette)
    set({ palette })
  },
}))

paint(useTheme.getState().mode)
paintPalette(useTheme.getState().palette)

darkQuery().addEventListener('change', (event) => {
  if (useTheme.getState().pref !== 'system') return
  const mode: ThemeMode = event.matches ? 'dark' : 'light'
  paint(mode)
  useTheme.setState({ mode })
})

export const THEME_OPTIONS: ReadonlyArray<{ value: ThemePref; label: string }> = [
  { value: 'light', label: 'Claro' },
  { value: 'dark', label: 'Oscuro' },
  { value: 'system', label: 'Sistema' },
]

export const PALETTE_OPTIONS: ReadonlyArray<{
  value: PalettePref
  label: string
  hint: string
}> = [
  { value: 'papel', label: 'Papel', hint: 'Grises cálidos, como una hoja impresa.' },
  { value: 'nieve', label: 'Nieve', hint: 'Blanco y gris frío, la paleta original.' },
]
