import { type RefObject, useEffect } from 'react'
import { useAnnotations } from '../../store/annotations'
import { type Grip, gripAt, type Lines, orderGrips, spanOf } from './caret'
import { readRange, selectionRects } from './selection'
import { clearSelectionPaint, type GripEnd, gripUnder, paintSelection } from './touchSelect'

/** Lo que hay que aguantar quieto para que el gesto deje de ser scroll y pase
 *  a ser subrayado. Corto, porque nadie apoya el dedo un tercio de segundo sin
 *  querer; largo, porque pasar página es un roce y no puede acabar marcando
 *  texto. Justo donde acaba el `TAP_TIME` de `chrome.ts`, que es hasta dónde un
 *  dedo apoyado cuenta como toque: los dos números se tocan sin dejar hueco, y
 *  quién manda en el límite lo decide el borrador y no el reloj. */
const HOLD = 300
/** Y lo que se puede temblar mientras tanto sin perderlo. */
const SLOP = 10
/** Franja de los bordes donde la selección arrastra el papel consigo. */
const EDGE = 72
/** Tope de lo que corre el papel por fotograma dentro de esa franja. */
const SPEED = 16

/** Selección de texto con el dedo, hecha a mano.
 *
 *  La nativa no vale en un lector: en cuanto se mantiene el dedo sobre el texto
 *  el sistema saca su lupa, que tapa justo el renglón que se está marcando, y
 *  encima entrega el gesto a unos tiradores pensados para un campo de
 *  formulario, no para un párrafo. Aquí la capa de texto se declara
 *  inseleccionable —eso es lo que apaga la lupa y el menú de sistema— y el
 *  gesto se reconstruye entero: mantener para empezar, arrastrar para extender,
 *  soltar para que salga el popover de colores, igual que el ratón en
 *  escritorio.
 *
 *  Va por palabras y no por caracteres a propósito: el dedo tapa el renglón y
 *  no tiene la puntería del cursor. Lo que devuelve la puntería son los dos
 *  tiradores que quedan en los extremos: mientras el popover está abierto se
 *  pueden agarrar y arrastrar para estirar o recortar lo marcado, tantas veces
 *  como haga falta, sin volver a empezar. Por eso el ancla y la cabeza no se
 *  tiran al soltar el dedo —viven hasta que la selección se descarta—, que es
 *  lo único que separa un extremo agarrable de un dibujo.
 *
 *  Y por eventos de puntero y no de tacto, para que un ratón en una pantalla
 *  táctil siga sirviendo; los de tacto se usan solo para lo único que los de
 *  puntero no saben hacer, que es impedir que el papel se mueva mientras se
 *  marca. */
export function useTouchSelect(scroller: RefObject<HTMLElement | null>, enabled: boolean): void {
  useEffect(() => {
    const el = scroller.current
    if (!enabled || !el) return

    let timer = 0
    let frame = 0
    let armed = false
    /** Puntero del gesto en curso, o −1 si no hay ninguno. */
    let pointer = -1
    /** Los dos extremos de lo marcado. Sobreviven al gesto que los puso: son
     *  lo que hay detrás de los tiradores, y sin ellos ajustar la selección
     *  sería rehacerla. */
    let anchor: Grip | null = null
    let head: Grip | null = null
    let lines: Lines = new WeakMap()
    let at = { x: 0, y: 0 }
    let hadDraft = false

    // Termina el gesto, no la selección: al soltar el dedo lo marcado se queda
    // —con sus tiradores— esperando a ver si se ajusta o se descarta.
    const stop = () => {
      window.clearTimeout(timer)
      window.cancelAnimationFrame(frame)
      timer = 0
      frame = 0
      armed = false
      pointer = -1
    }

    /** Y esto sí la termina: se van los renglones, los tiradores y los dos
     *  extremos que dejaban seguir estirando. */
    const forget = () => {
      anchor = null
      head = null
      clearSelectionPaint()
    }

    const cancel = () => {
      stop()
      forget()
    }

    const span = (): Range | null => (anchor && head ? spanOf(anchor, head) : null)

    const paint = () => {
      const range = span()
      paintSelection(range ? selectionRects(range) : new Map())
    }

    const arm = () => {
      timer = 0
      const grip = gripAt(at.x, at.y, lines)
      // Sobre un margen en blanco no hay palabra que agarrar: el gesto se
      // queda en lo que era, un dedo apoyado.
      if (!grip) {
        stop()
        return
      }
      armed = true
      anchor = grip
      head = grip
      // Un golpecito donde lo haya: el gesto acaba de cambiar de significado y
      // el dedo tapa justo la palabra que lo confirma.
      navigator.vibrate?.(8)
      paint()
    }

    /** Lleva la cabeza de la selección a donde está el dedo ahora mismo. */
    const follow = () => {
      const grip = gripAt(at.x, at.y, lines)
      if (grip) head = grip
    }

    const tick = () => {
      frame = 0
      if (!armed) return

      // Cerca del borde el papel corre solo, proporcional a lo que se ha
      // entrado en la franja: sin esto no se puede marcar nada más largo que
      // la pantalla.
      const box = el.getBoundingClientRect()
      const over = at.y - (box.y + EDGE)
      const under = at.y - (box.bottom - EDGE)
      const push =
        over < 0 ? Math.max(-SPEED, over / 4) : under > 0 ? Math.min(SPEED, under / 4) : 0
      if (push !== 0) el.scrollTop += push

      follow()
      paint()
      // Mientras el papel corra hay que seguir mirando aunque el dedo esté
      // quieto; si no corre, ya despertará el siguiente movimiento.
      if (push !== 0) frame = window.requestAnimationFrame(tick)
    }

    /** Intenta agarrar uno de los dos tiradores. El extremo que se coge pasa a
     *  ser la cabeza y el otro se queda de ancla, que es lo que permite
     *  estirar la selección por cualquiera de sus dos lados. */
    const grab = (x: number, y: number): GripEnd | null => {
      if (!anchor || !head) return null
      const which = gripUnder(x, y)
      if (!which) return null
      const sides = orderGrips(anchor, head)
      if (!sides) return null
      anchor = which === 'start' ? sides.to : sides.from
      head = which === 'start' ? sides.from : sides.to
      return which
    }

    const onDown = (event: PointerEvent) => {
      // Un segundo dedo es un pellizco para hacer zoom: el subrayado se retira
      // en vez de disputárselo.
      if (pointer !== -1) {
        cancel()
        return
      }
      if (event.button > 0) return
      if (!(event.target instanceof Element) || !event.target.closest('.pdf-page')) return
      pointer = event.pointerId
      at = { x: event.clientX, y: event.clientY }
      // Las cajas de los renglones se miden una vez por gesto: mientras se
      // arrastra nada se recoloca.
      lines = new WeakMap()

      // Sobre un tirador el gesto arranca ya marcando. La espera del principio
      // es para decidir que se quiere marcar, y eso ya está decidido: cobrarla
      // otra vez sería hacer pagar dos veces la misma decisión.
      if (grab(event.clientX, event.clientY)) {
        armed = true
        navigator.vibrate?.(8)
        return
      }
      timer = window.setTimeout(arm, HOLD)
    }

    const onMove = (event: PointerEvent) => {
      if (event.pointerId !== pointer) return
      if (!armed) {
        // Moverse antes de tiempo es hacer scroll, y hacer scroll no es marcar.
        if (Math.abs(event.clientX - at.x) > SLOP || Math.abs(event.clientY - at.y) > SLOP) stop()
        return
      }
      at = { x: event.clientX, y: event.clientY }
      if (frame === 0) frame = window.requestAnimationFrame(tick)
    }

    const onUp = (event: PointerEvent) => {
      if (event.pointerId !== pointer) return
      const done = armed
      // Donde se levanta el dedo es donde acaba la selección, y hay que
      // atenderlo aquí: el último movimiento puede no haber llegado a tener
      // fotograma —soltar deprisa cancela el que estaba pedido— y ese es justo
      // el que dice dónde se ha querido acabar. Un arrastre corto entero cabe
      // entre dos fotogramas.
      if (done) {
        at = { x: event.clientX, y: event.clientY }
        follow()
      }
      const range = span()
      stop()
      if (!done) return
      if (!range) {
        forget()
        return
      }
      const { slices, box } = readRange(range)
      if (slices.length === 0 || !box) {
        forget()
        return
      }
      // La pintura se queda —el popover flota sobre la selección y tiene que
      // haber algo debajo— y con ella los tiradores, ya en su sitio de verdad.
      // La quita el borrador al cerrarse.
      paintSelection(selectionRects(range))
      useAnnotations.getState().openDraft({ kind: 'text', slices, box })
    }

    // Lo único que los eventos de puntero no pueden: mientras se marca, el
    // papel no se mueve. Tiene que ser un oyente activo —`passive: false`— o el
    // navegador ni pregunta.
    const onTouchMove = (event: TouchEvent) => {
      if (armed && event.cancelable) event.preventDefault()
    }

    // Android saca su menú de contexto en la pulsación larga, justo encima del
    // gesto que la usa para otra cosa.
    const onContextMenu = (event: Event) => {
      if (armed || timer !== 0) event.preventDefault()
    }

    // Cerrar el popover —tocando fuera, aplicando un color, con Escape— es lo
    // que descarta la selección. Aquí no hace falta saber por qué se fue.
    //
    // Menos cuando el gesto ya está marcando: agarrar un tirador cierra el
    // popover de camino, porque es una pulsación fuera de él, y esa no puede
    // llevarse por delante justo lo que se está ajustando. Llega a tiempo de
    // saberlo porque el oyente del lienzo corre antes que el del documento.
    const unsubscribe = useAnnotations.subscribe((state) => {
      const has = state.draft !== null
      if (hadDraft && !has && !armed) forget()
      hadDraft = has
    })

    el.addEventListener('pointerdown', onDown)
    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerup', onUp)
    el.addEventListener('pointercancel', cancel)
    el.addEventListener('touchmove', onTouchMove, { passive: false })
    el.addEventListener('contextmenu', onContextMenu)
    return () => {
      unsubscribe()
      cancel()
      el.removeEventListener('pointerdown', onDown)
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerup', onUp)
      el.removeEventListener('pointercancel', cancel)
      el.removeEventListener('touchmove', onTouchMove)
      el.removeEventListener('contextmenu', onContextMenu)
    }
  }, [scroller, enabled])
}
