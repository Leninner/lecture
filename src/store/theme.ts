import { create } from 'zustand'

export type ThemePref = 'system' | 'light' | 'dark'
export type ThemeMode = 'light' | 'dark'

const KEY = 'lecture-xi.theme'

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

/** Única fuente de verdad del tema en el DOM: el CSS solo mira data-theme. */
function paint(mode: ThemeMode): void {
  document.documentElement.dataset.theme = mode
}

interface ThemeStore {
  pref: ThemePref
  mode: ThemeMode
  setPref: (pref: ThemePref) => void
}

const initialPref = readStored()

export const useTheme = create<ThemeStore>()((set) => ({
  pref: initialPref,
  mode: resolve(initialPref),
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
}))

paint(useTheme.getState().mode)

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
