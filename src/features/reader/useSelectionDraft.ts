import { useEffect } from 'react'
import { useAnnotations } from '../../store/annotations'
import { readSelection } from './selection'

/** Teclas que mueven la selección; solo con ellas merece la pena releerla. */
const SELECT_KEYS = /^(Arrow(Left|Right|Up|Down)|Home|End|Page(Up|Down)|a|A)$/

const closest = (target: EventTarget | null, selector: string): boolean =>
  target instanceof Element && target.closest(selector) !== null

const inside = (target: EventTarget | null): boolean => closest(target, '[data-annotations-ui]')

/** Abre el popover al soltar una selección y lo cierra al pulsar fuera.
 *
 *  Cerrar va en `pointerdown` y abrir en `pointerup` a propósito: así, al
 *  pulsar sobre otro subrayado, el popover viejo se va antes de que el clic
 *  abra el nuevo, en vez de cerrarse justo después de abrirlo.
 *
 *  @param native Si el navegador selecciona texto por su cuenta. En pantallas
 *  táctiles no: ahí la capa de texto es inseleccionable —así no sale la lupa—
 *  y del gesto se encarga `useTouchSelect`, que abre el borrador él mismo.
 *  Leer entonces la selección del navegador, que está vacía, cerraría el
 *  popover recién abierto. Cerrar al pulsar fuera sí sigue haciendo falta. */
export function useSelectionDraft(enabled: boolean, native: boolean): void {
  useEffect(() => {
    if (!enabled) return

    const read = () => {
      const { slices, box } = readSelection()
      const store = useAnnotations.getState()
      if (slices.length > 0 && box) store.openDraft({ kind: 'text', slices, box })
      else if (store.draft?.kind === 'text') store.closeDraft()
    }
    // La selección se asienta después del evento, no durante.
    const later = () => window.setTimeout(read, 0)

    // Solo se relee la selección si el gesto empezó sobre una página. Pulsar
    // una miniatura o un botón de la barra **no** limpia la selección en
    // Chrome, así que sin esto el `pointerup` reabriría el popover que el
    // `pointerdown` acababa de cerrar.
    let fromPage = false

    const onDown = (event: PointerEvent) => {
      fromPage = closest(event.target, '.pdf-page')
      if (!inside(event.target)) useAnnotations.getState().closeDraft()
    }
    const onUp = (event: PointerEvent) => {
      const started = fromPage
      fromPage = false
      if (native && started && !inside(event.target)) later()
    }
    const onKeyUp = (event: KeyboardEvent) => {
      if (!native) return
      if ((event.shiftKey || event.metaKey || event.ctrlKey) && SELECT_KEYS.test(event.key)) later()
    }

    document.addEventListener('pointerdown', onDown)
    document.addEventListener('pointerup', onUp)
    document.addEventListener('keyup', onKeyUp)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('pointerup', onUp)
      document.removeEventListener('keyup', onKeyUp)
    }
  }, [enabled, native])
}
