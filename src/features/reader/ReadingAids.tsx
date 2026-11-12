import { type RefObject, useEffect, useRef } from 'react'
import { useAnnotations } from '../../store/annotations'
import { useCursorPrefs } from '../../store/cursor'
import { pageAt } from './caret'
import { getPage } from './pageRegistry'
import { lastRowAbove, rowIndexAt, rowsOf } from './readingLines'

/** Cuánto puede alejarse el puntero del papel y seguir contando como «sobre
 *  la página»: el margen blanco de alrededor es donde descansa la mano. */
const REACH = 48
/** Una pantalla «pasada» es un salto de entre un 30 % y una pantalla entera:
 *  menos es leer con la rueda, más es que no queda nada a la vista que marcar. */
const PAGED_MIN = 0.3
const MARK_MS = 2800
const SCROLL_IDLE = 160
/** Un toque, no un arrastre: lo mismo que usan las zonas de toque. */
const TAP_SLOP = 10

/** Dónde está quien lee. Con ratón es el puntero; con el dedo, el renglón que
 *  se tocó, guardado en coordenadas de la página para que siga con ella al
 *  hacer scroll. */
type Anchor =
  | { kind: 'client'; x: number; y: number }
  | { kind: 'page'; page: number; fx: number; fy: number }

interface Mark {
  page: number
  y: number
  h: number
  until: number
}

/** Regla, foco, linterna y marca de avance. Es una capa fija recortada a la
 *  caja del scroller y no un hijo del papel: así una sola capa sirve para todas
 *  las páginas visibles, y la virtualización no la desmonta.
 *
 *  Todo se coloca a mano en vez de por estado de React: el puntero se mueve a
 *  60 Hz y la lista de páginas no tiene por qué repintarse por ello. */
export function ReadingAids({
  scroller,
  bottomInset,
}: {
  scroller: RefObject<HTMLElement | null>
  bottomInset: number
}) {
  const box = useRef<HTMLDivElement>(null)
  const band = useRef<HTMLDivElement>(null)
  const hole = useRef<HTMLDivElement>(null)
  const lantern = useRef<HTMLDivElement>(null)
  const mark = useRef<HTMLDivElement>(null)
  const insetRef = useRef(bottomInset)
  useEffect(() => {
    insetRef.current = bottomInset
  }, [bottomInset])

  useEffect(() => {
    const el = scroller.current
    if (!el) return

    let anchor: Anchor | null = null
    let pressing = false
    let frame = 0
    let markState: Mark | null = null
    let markTimer = 0
    let scrollTimer = 0
    let scrollStart: number | null = null
    let tap: { x: number; y: number; id: number } | null = null

    const hide = (node: HTMLElement | null) => {
      if (node) node.style.display = 'none'
    }

    const pointOf = (a: Anchor): { x: number; y: number } | null => {
      if (a.kind === 'client') return { x: a.x, y: a.y }
      const handle = getPage(a.page)
      if (!handle) return null
      const r = handle.element.getBoundingClientRect()
      return { x: r.left + a.fx * r.width, y: r.top + a.fy * r.height }
    }

    const update = () => {
      frame = 0
      const container = box.current
      if (!container) return
      const prefs = useCursorPrefs.getState()
      const view = el.getBoundingClientRect()
      container.style.left = `${view.left}px`
      container.style.top = `${view.top}px`
      container.style.width = `${el.clientWidth}px`
      container.style.height = `${el.clientHeight}px`

      hide(band.current)
      hide(hole.current)
      hide(lantern.current)
      hide(mark.current)

      // La marca de avance va por su cuenta: no depende del puntero.
      if (markState && performance.now() < markState.until && mark.current) {
        const handle = getPage(markState.page)
        if (handle) {
          const r = handle.element.getBoundingClientRect()
          const node = mark.current
          node.style.display = 'block'
          node.style.left = `${r.left - view.left}px`
          node.style.width = `${r.width}px`
          node.style.top = `${r.top - view.top + markState.y}px`
          node.style.height = `${markState.h}px`
        }
      }

      // Con un subrayado a medias, o arrastrando para seleccionar, las ayudas
      // se apartan: taparían justo lo que se está marcando.
      if (prefs.aid === 'none' || !anchor || pressing || useAnnotations.getState().draft) return
      const point = pointOf(anchor)
      if (!point) return
      const x = point.x - view.left
      const y = point.y - view.top

      if (prefs.aid === 'lantern') {
        const node = lantern.current
        if (!node) return
        node.style.display = 'block'
        node.style.setProperty('--x', `${x}px`)
        node.style.setProperty('--y', `${y}px`)
        node.style.setProperty('--r', `${prefs.lanternRadius}px`)
        return
      }

      const handle = pageAt(point.x, point.y)
      if (!handle) return
      const page = handle.element.getBoundingClientRect()
      const away =
        Math.max(0, page.left - point.x, point.x - page.right) +
        Math.max(0, page.top - point.y, point.y - page.bottom)
      if (away > REACH) return
      const rows = rowsOf(handle)
      const at = rowIndexAt(rows, point.y - page.top)
      if (at < 0) return
      const px = page.left - view.left
      const py = page.top - view.top

      if (prefs.aid === 'ruler') {
        const row = rows[at]!
        const node = band.current
        if (!node) return
        const pad = Math.max(3, row.h * 0.2)
        node.style.display = 'block'
        node.dataset.style = prefs.rulerStyle
        node.style.left = `${px + row.x - 8}px`
        node.style.width = `${row.w + 16}px`
        if (prefs.rulerStyle === 'band') {
          node.style.top = `${py + row.y - pad}px`
          node.style.height = `${row.h + pad * 2}px`
        } else {
          node.style.top = `${py + row.y + row.h + 2}px`
          node.style.height = '2px'
        }
        return
      }

      // Foco: se ve el bloque de renglones alrededor y el resto se apaga.
      const half = Math.floor(prefs.focusLines / 2)
      const from = rows[Math.max(0, at - half)]!
      const to = rows[Math.min(rows.length - 1, at + half)]!
      const node = hole.current
      if (!node) return
      const pad = Math.max(4, from.h * 0.3)
      node.style.display = 'block'
      node.style.left = `${px}px`
      node.style.width = `${page.width}px`
      node.style.top = `${py + from.y - pad}px`
      node.style.height = `${to.y + to.h - from.y + pad * 2}px`
    }

    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(update)
    }

    const onMove = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return
      anchor = { kind: 'client', x: event.clientX, y: event.clientY }
      schedule()
    }
    const onLeave = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return
      anchor = null
      schedule()
    }
    const onDown = (event: PointerEvent) => {
      if (event.pointerType === 'touch') {
        tap = { x: event.clientX, y: event.clientY, id: event.pointerId }
        return
      }
      if (event.button === 0) {
        pressing = true
        schedule()
      }
    }
    const onUp = (event: PointerEvent) => {
      if (pressing) {
        pressing = false
        schedule()
      }
      const from = tap
      tap = null
      if (!from || event.pointerId !== from.id) return
      if (Math.hypot(event.clientX - from.x, event.clientY - from.y) > TAP_SLOP) return
      // Con el dedo la ayuda se ancla al renglón que se toca.
      const handle = pageAt(event.clientX, event.clientY)
      if (!handle) return
      const r = handle.element.getBoundingClientRect()
      anchor = {
        kind: 'page',
        page: handle.page,
        fx: (event.clientX - r.left) / r.width,
        fy: (event.clientY - r.top) / r.height,
      }
      schedule()
    }
    const onCancel = () => {
      tap = null
    }

    const placeMark = (delta: number) => {
      const view = el.getBoundingClientRect()
      const visible = el.clientHeight - insetRef.current
      if (delta < visible * PAGED_MIN || delta >= visible) return
      // El pie de antes, en coordenadas de ahora: ha subido `delta` píxeles.
      const y = view.top + el.clientHeight - insetRef.current - delta
      const handle = pageAt(view.left + view.width / 2, y)
      if (!handle) return
      const page = handle.element.getBoundingClientRect()
      if (y < page.top || y > page.bottom) return
      const rows = rowsOf(handle)
      const at = lastRowAbove(rows, y - page.top)
      if (at < 0) return
      const row = rows[at]!
      markState = { page: handle.page, y: row.y, h: row.h, until: performance.now() + MARK_MS }
      // Reiniciar la animación: un nodo que ya terminó no vuelve a correr solo.
      const node = mark.current
      if (node) {
        node.classList.remove('reading-mark--on')
        void node.offsetWidth
        node.classList.add('reading-mark--on')
      }
      window.clearTimeout(markTimer)
      markTimer = window.setTimeout(() => {
        markState = null
        schedule()
      }, MARK_MS)
    }

    const onScroll = () => {
      schedule()
      if (scrollStart === null) scrollStart = el.scrollTop
      window.clearTimeout(scrollTimer)
      scrollTimer = window.setTimeout(() => {
        const start = scrollStart ?? el.scrollTop
        scrollStart = null
        if (useCursorPrefs.getState().advanceMark) placeMark(el.scrollTop - start)
      }, SCROLL_IDLE)
    }

    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerleave', onLeave)
    el.addEventListener('pointerdown', onDown)
    el.addEventListener('pointercancel', onCancel)
    el.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('pointerup', onUp)
    window.addEventListener('resize', schedule)
    const unsubscribe = useCursorPrefs.subscribe(schedule)
    const unsubscribeNotes = useAnnotations.subscribe(schedule)
    schedule()

    return () => {
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerleave', onLeave)
      el.removeEventListener('pointerdown', onDown)
      el.removeEventListener('pointercancel', onCancel)
      el.removeEventListener('scroll', onScroll)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('resize', schedule)
      unsubscribe()
      unsubscribeNotes()
      window.cancelAnimationFrame(frame)
      window.clearTimeout(markTimer)
      window.clearTimeout(scrollTimer)
    }
  }, [scroller])

  return (
    <div
      ref={box}
      aria-hidden
      data-reading-aids
      className="pointer-events-none fixed z-[5] overflow-hidden"
    >
      <div ref={mark} className="reading-mark" style={{ display: 'none' }} />
      <div ref={band} className="reading-ruler" style={{ display: 'none' }} />
      <div ref={hole} className="reading-focus" style={{ display: 'none' }} />
      <div ref={lantern} className="reading-lantern" style={{ display: 'none' }} />
    </div>
  )
}
