import { type RefObject, useEffect } from 'react'
import { useAnnotations } from '../../store/annotations'
import { useReader } from '../../store/reader'
import { TAP_SLOP, TAP_TIME, zoneAt } from './chrome'

/** El papel se reparte en tres columnas y un toque en cada una pide una cosa:
 *  el centro alterna las barras, y donde la disposición pagina, los lados pasan
 *  hoja adelante y atrás.
 *
 *  Las barras iban antes con el scroll —se escondían al bajar, volvían al
 *  subir— y eso las convertía en un efecto secundario de leer: bastaba corregir
 *  media línea hacia arriba para tenerlas otra vez encima del texto. Un toque
 *  es una decisión, y solo ocurre cuando se ha tomado.
 *
 *  Escucha en el lienzo de lectura y no en el documento: los paneles que se
 *  superponen —el cajón, la hoja de anotaciones, el popover— quedan fuera de
 *  este árbol, así que tocarlos no puede llegar aquí por accidente.
 *
 *  @param bars   Si las barras se pueden esconder, o sea, si son las flotantes
 *                del teléfono. En un tablet apaisado la barra es la de
 *                escritorio y no se mueve; los lados sí siguen pasando hoja.
 *  @param paging Si la disposición pagina. */
export function useTapZones(
  scroller: RefObject<HTMLElement | null>,
  bars: boolean,
  paging: boolean,
): void {
  useEffect(() => {
    const el = scroller.current
    const { setChrome } = useReader.getState()
    if (!bars) setChrome(true)
    if (!el || (!bars && !paging)) return

    /** Dónde y cuándo empezó el toque, o `null` si este gesto ya no puede
     *  serlo: arrancó con el popover abierto, se fue de viaje o se canceló. */
    let start: { x: number; y: number; at: number; id: number } | null = null

    const onDown = (event: PointerEvent) => {
      // Con algo abierto, el toque solo sirve para descartarlo. Quien cierra es
      // `useSelectionDraft`; aquí basta con no cobrarle además la página.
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
      // hecho su trabajo, y no debe encima pasar la hoja de debajo del popover.
      if (useAnnotations.getState().draft) return

      const box = el.getBoundingClientRect()
      const zone = zoneAt(event.clientX - box.x, event.clientY - box.y, box, paging)
      if (zone === null) return

      const reader = useReader.getState()
      if (zone === 'bars') {
        if (bars) reader.setChrome(!reader.chrome)
        return
      }
      // Con animación, y no de golpe como el salto desde el índice: pasar hoja
      // con el dedo quiere ver moverse el papel para saber hacia dónde va.
      reader.stepSlot(zone === 'forward' ? 1 : -1, true)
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
  }, [scroller, bars, paging])
}
