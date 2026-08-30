import { type RefObject, useEffect } from 'react'
import { useAnnotations } from '../../store/annotations'
import { useReader } from '../../store/reader'
import { inCenter, TAP_SLOP, TAP_TIME } from './chrome'

/** Las barras del teléfono se alternan con un toque en el centro del papel.
 *
 *  Antes iban con el scroll —se escondían al bajar, volvían al subir—, y eso
 *  las convertía en un efecto secundario de leer: bastaba corregir media línea
 *  hacia arriba para que reaparecieran encima del texto. Un toque es una
 *  decisión, y solo ocurre cuando se ha tomado.
 *
 *  Escucha en el lienzo de lectura y no en el documento: los paneles que se
 *  superponen —el cajón, la hoja de anotaciones, el popover— quedan fuera de
 *  este árbol, así que tocarlos no puede llegar aquí por accidente. */
export function useChromeTap(scroller: RefObject<HTMLElement | null>, enabled: boolean): void {
  useEffect(() => {
    const el = scroller.current
    const { setChrome } = useReader.getState()
    if (!enabled || !el) {
      setChrome(true)
      return
    }

    /** Dónde y cuándo empezó el toque, o `null` si este gesto ya no puede
     *  serlo: arrancó con el popover abierto, se fue de viaje o se canceló. */
    let start: { x: number; y: number; at: number; id: number } | null = null

    const onDown = (event: PointerEvent) => {
      // Con algo abierto, el toque solo sirve para descartarlo. Quien cierra es
      // `useSelectionDraft`; aquí basta con no cobrarle además las barras.
      start = useAnnotations.getState().draft
        ? null
        : { x: event.clientX, y: event.clientY, at: event.timeStamp, id: event.pointerId }
    }

    const onUp = (event: PointerEvent) => {
      const from = start
      start = null
      if (!from || event.pointerId !== from.id) return
      if (event.timeStamp - from.at > TAP_TIME) return
      if (Math.abs(event.clientX - from.x) > TAP_SLOP) return
      if (Math.abs(event.clientY - from.y) > TAP_SLOP) return
      // Un toque que acaba de abrir algo —un subrayado, una selección— ya ha
      // hecho su trabajo, y no debe encima mover las barras debajo del popover.
      if (useAnnotations.getState().draft) return

      const box = el.getBoundingClientRect()
      if (!inCenter(event.clientX - box.x, event.clientY - box.y, box)) return
      const reader = useReader.getState()
      reader.setChrome(!reader.chrome)
    }

    // Al empezar un scroll el navegador cancela el puntero: ese gesto ya no es
    // un toque, y sin esto el `pointerup` que nunca llega dejaría el inicio
    // guardado para el siguiente.
    const onCancel = () => {
      start = null
    }

    el.addEventListener('pointerdown', onDown)
    el.addEventListener('pointerup', onUp)
    el.addEventListener('pointercancel', onCancel)
    return () => {
      el.removeEventListener('pointerdown', onDown)
      el.removeEventListener('pointerup', onUp)
      el.removeEventListener('pointercancel', onCancel)
      // Al pasar a escritorio o al cerrar, las barras vuelven: si no, girar el
      // teléfono con ellas escondidas las dejaría fuera para siempre.
      setChrome(true)
    }
  }, [scroller, enabled])
}
