import { useMediaQuery } from '../../components/useMediaQuery'
import { useLayoutPref } from '../../store/layout'
import { BOOK_MIN, type LayoutMode, resolveLayout } from './layout'

/** La preferencia guardada, resuelta contra la pantalla de ahora mismo. Se
 *  recalcula al girar el dispositivo porque `(orientation: portrait)` es una
 *  media query como cualquier otra. */
export function useLayoutMode(): LayoutMode {
  const pref = useLayoutPref((s) => s.pref)
  const coarse = useMediaQuery('(pointer: coarse)')
  const portrait = useMediaQuery('(orientation: portrait)')
  // De la anchura solo importa si cruza el umbral del libro, así que basta una
  // media query: se re-renderiza al cruzarlo y no en cada píxel de un arrastre
  // de ventana.
  const wide = useMediaQuery(`(min-width: ${BOOK_MIN}px)`)

  return resolveLayout(pref, { coarse, portrait, width: wide ? BOOK_MIN : BOOK_MIN - 1 })
}
