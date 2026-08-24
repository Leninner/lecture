import { type RefObject, useEffect } from 'react'
import { useReader } from '../../store/reader'
import { CHROME_START, type ChromeState, nextChrome } from './chrome'

/** Esconde las barras al bajar y las devuelve al subir, como el navegador del
 *  teléfono.
 *
 *  Escucha el scroll por su cuenta en vez de colgarse del `measure` de
 *  `PageList`: los dos miran el mismo número, pero la virtualización tiene que
 *  correr siempre y esto solo en móvil, y entrelazarlos ataría el cálculo de
 *  qué páginas se pintan a una decisión de decoración.
 *
 *  No hace falta callarse mientras se arrastra para seleccionar texto: si el
 *  dedo está seleccionando, el contenedor no está haciendo scroll, así que no
 *  llega ningún evento y no hay nada que decidir. */
export function useChromeAutoHide(scroller: RefObject<HTMLElement | null>, enabled: boolean): void {
  useEffect(() => {
    const el = scroller.current
    const { setChrome } = useReader.getState()
    if (!enabled || !el) {
      setChrome(true)
      return
    }

    let state: ChromeState = CHROME_START
    let frame = 0

    const read = () => {
      frame = 0
      const next = nextChrome(state, {
        top: el.scrollTop,
        height: el.clientHeight,
        total: el.scrollHeight,
      })
      if (next === state) return
      state = next
      setChrome(next.shown)
    }

    const onScroll = () => {
      if (frame) return
      frame = window.requestAnimationFrame(read)
    }

    el.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.cancelAnimationFrame(frame)
      el.removeEventListener('scroll', onScroll)
      // Al pasar a escritorio o al cerrar, las barras vuelven: si no, girar el
      // teléfono con ellas escondidas las dejaría fuera para siempre.
      setChrome(true)
    }
  }, [scroller, enabled])
}
