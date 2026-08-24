import { create } from 'zustand'
import type { LayoutPref } from '../features/reader/layout'

const KEY = 'lecture-xi.layout'

const VALUES: readonly LayoutPref[] = ['auto', 'flow', 'page', 'book', 'swipe']

function readStored(): LayoutPref {
  try {
    const value = localStorage.getItem(KEY)
    return VALUES.includes(value as LayoutPref) ? (value as LayoutPref) : 'auto'
  } catch {
    return 'auto'
  }
}

interface LayoutStore {
  pref: LayoutPref
  setPref: (pref: LayoutPref) => void
}

/** Solo la preferencia. Resolverla contra la pantalla es cosa de
 *  `useLayoutMode`, igual que el tema separa `pref` de `mode`. */
export const useLayoutPref = create<LayoutStore>()((set) => ({
  pref: readStored(),
  setPref: (pref) => {
    try {
      localStorage.setItem(KEY, pref)
    } catch {
      // Storage bloqueado: la disposición vale para esta sesión y ya.
    }
    set({ pref })
  },
}))

export const LAYOUT_OPTIONS: ReadonlyArray<{ value: LayoutPref; label: string }> = [
  { value: 'auto', label: 'Auto' },
  { value: 'flow', label: 'Continuo' },
  { value: 'page', label: 'Página' },
  { value: 'book', label: 'Libro' },
  { value: 'swipe', label: 'Swipe' },
]
