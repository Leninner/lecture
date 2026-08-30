import { useCallback, useEffect, useRef, useState } from 'react'
import { TextLayer } from 'pdfjs-dist'
import type { PDFDocumentProxy, PDFPageProxy, RenderTask } from 'pdfjs-dist'
import { boundingBox } from '../../lib/anchor'
import type { AnnotationRecord, NormRect } from '../../lib/db'
import { getPageText } from '../../lib/pageText'
import { type PageSize, pageSize } from '../../lib/pdf'
import { useAnnotations } from '../../store/annotations'
import { clearMatches, paintMatches, type TextRange } from './highlight'
import { HighlightLayer } from './HighlightLayer'
import { makeHandle, type PageHandle, registerPage } from './pageRegistry'
import { type PaintedNote, usePaintedNotes } from './painted'

interface PageViewProps {
  pdf: PDFDocumentProxy
  pageNumber: number
  scale: number
  size: PageSize
  /** Fuera de la ventana de virtualización solo queda el hueco en blanco. */
  active: boolean
  ranges: readonly TextRange[]
  notes: readonly AnnotationRecord[]
  selected: string | null
  /** Rectángulo de área ya soltado y a la espera de color: se sigue viendo
   *  mientras el popover está abierto, o el popover flotaría sobre nada. */
  pending: NormRect | null
  /** PDF sin capa de texto: el arrastre dibuja un rectángulo en vez de seleccionar. */
  area: boolean
  onSize: (pageNumber: number, size: PageSize) => void
  onPick: (id: string, box: DOMRect) => void
  onArea: (pageNumber: number, rect: NormRect, box: DOMRect) => void
}

interface Job {
  cancelled: boolean
  page: PDFPageProxy | null
  layer: TextLayer | null
  task: RenderTask | null
  /** Los dibujos se numeran: con dos zooms seguidos el lento no pisa al rápido. */
  draws: number
}

interface Marquee {
  x: number
  y: number
  w: number
  h: number
}

// Más de 2× no se distingue en pantalla y cuadruplica la memoria del lienzo.
const maxRatio = 2

/** Por debajo de esto el arrastre fue un clic torcido, no un rectángulo. */
const MIN_AREA = { w: 0.012, h: 0.006 }

const pct = (value: number) => `${(value * 100).toFixed(3)}%`

export function PageView({
  pdf,
  pageNumber,
  scale,
  size,
  active,
  ranges,
  notes,
  selected,
  pending,
  area,
  onSize,
  onPick,
  onArea,
}: PageViewProps) {
  const pageRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const textRef = useRef<HTMLDivElement>(null)
  const selRef = useRef<HTMLDivElement>(null)
  const gripRef = useRef<HTMLDivElement>(null)
  const jobRef = useRef<Job | null>(null)
  const scaleRef = useRef(scale)
  const divsRef = useRef<readonly HTMLElement[]>([])
  const touchedRef = useRef<HTMLElement[]>([])
  const dragRef = useRef<{ x: number; y: number } | null>(null)
  const [handle, setHandle] = useState<PageHandle | null>(null)
  const [userUnit, setUserUnit] = useState(1)
  const [marquee, setMarquee] = useState<Marquee | null>(null)

  const painted = usePaintedNotes(handle, notes)
  const paintedRef = useRef(painted)

  useEffect(() => {
    paintedRef.current = painted
  }, [painted])

  const draw = useCallback(async (job: Job) => {
    const page = job.page
    if (!page || job.cancelled) return
    const seq = ++job.draws
    job.task?.cancel()

    const ratio = Math.min(window.devicePixelRatio || 1, maxRatio)
    const viewport = page.getViewport({ scale: scaleRef.current * ratio })
    // Se pinta en un lienzo aparte y se copia al terminar: mientras tanto el
    // visible conserva la imagen anterior estirada por CSS, así que al hacer
    // zoom la página no parpadea en blanco.
    const buffer = document.createElement('canvas')
    buffer.width = Math.max(1, Math.ceil(viewport.width))
    buffer.height = Math.max(1, Math.ceil(viewport.height))

    const task = page.render({ canvas: buffer, viewport, intent: 'display', background: '#FFFFFF' })
    job.task = task
    try {
      await task.promise
    } catch {
      // Cancelado por un zoom o por salir de pantalla: no hay nada que copiar.
      return
    } finally {
      if (job.task === task) job.task = null
      if (job.cancelled || seq !== job.draws) {
        buffer.width = 0
        buffer.height = 0
      }
    }
    if (job.cancelled || seq !== job.draws) return

    const canvas = canvasRef.current
    if (canvas) {
      canvas.width = buffer.width
      canvas.height = buffer.height
      canvas.getContext('2d')?.drawImage(buffer, 0, 0)
    }
    buffer.width = 0
    buffer.height = 0
  }, [])

  // Ciclo de vida de la página: lienzo y capa de texto mientras esté activa.
  useEffect(() => {
    if (!active) return

    const job: Job = { cancelled: false, page: null, layer: null, task: null, draws: 0 }
    jobRef.current = job
    let unregister: (() => void) | null = null

    void (async () => {
      const page = await pdf.getPage(pageNumber)
      if (job.cancelled) return
      job.page = page
      setUserUnit(page.userUnit)
      onSize(pageNumber, pageSize(page))
      void draw(job)

      const pageText = await getPageText(pdf, pageNumber)
      const host = textRef.current
      const root = pageRef.current
      if (job.cancelled || !host || !root) return

      host.replaceChildren()
      const layer = new TextLayer({
        textContentSource: pageText.content,
        container: host,
        viewport: page.getViewport({ scale: scaleRef.current }),
      })
      job.layer = layer
      try {
        await layer.render()
      } catch {
        // `cancel()` rechaza la promesa: es la salida normal al desmontar.
        return
      }
      if (job.cancelled) return
      divsRef.current = layer.textDivs
      // El registro se publica junto al estado: cuando `handle` deja de ser
      // null, la selección global ya puede encontrar esta página.
      const next = makeHandle(
        pageNumber,
        root,
        selRef.current,
        gripRef.current,
        layer.textDivs,
        pageText,
      )
      unregister = registerPage(next)
      setHandle(next)
    })()

    return () => {
      job.cancelled = true
      job.task?.cancel()
      job.layer?.cancel()
      job.page?.cleanup()
      unregister?.()
      jobRef.current = null
      divsRef.current = []
      touchedRef.current = []
      setHandle(null)
      setMarquee(null)
    }
  }, [pdf, pageNumber, active, draw, onSize])

  // El zoom no rehace la capa de texto: sus divs van en porcentajes y su
  // tamaño sale de --total-scale-factor. Solo hay que repintar el lienzo y
  // dejar que pdf.js recalcule el estirado horizontal de algunos textos.
  useEffect(() => {
    scaleRef.current = scale
    const job = jobRef.current
    if (!job?.page) return
    void draw(job)
    job.layer?.update({ viewport: job.page.getViewport({ scale }) })
  }, [scale, draw])

  useEffect(() => {
    if (!handle) return
    clearMatches(touchedRef.current)
    touchedRef.current = []
    if (ranges.length === 0) return

    const marks = paintMatches(divsRef.current, handle.text, ranges)
    touchedRef.current = marks.touched
    marks.current?.scrollIntoView({ block: 'center', inline: 'nearest' })
  }, [handle, ranges])

  /** Caja en pantalla de una anotación, para colocarle el popover encima. */
  const screenBox = useCallback((rects: readonly NormRect[]): DOMRect | null => {
    const box = pageRef.current?.getBoundingClientRect()
    const bounds = boundingBox(rects)
    if (!box || !bounds) return null
    return new DOMRect(
      box.x + bounds.x * box.width,
      box.y + bounds.y * box.height,
      bounds.w * box.width,
      bounds.h * box.height,
    )
  }, [])

  /** Anotación bajo el puntero. Gana la más pequeña: dos subrayados que se
   *  solapan siguen siendo alcanzables por separado. */
  const hitTest = useCallback((clientX: number, clientY: number): PaintedNote | null => {
    const box = pageRef.current?.getBoundingClientRect()
    if (!box || box.width <= 0 || box.height <= 0) return null
    const x = (clientX - box.x) / box.width
    const y = (clientY - box.y) / box.height

    let best: PaintedNote | null = null
    let smallest = Infinity
    for (const note of paintedRef.current) {
      for (const rect of note.rects) {
        if (x < rect.x || x > rect.x + rect.w || y < rect.y || y > rect.y + rect.h) continue
        const size = rect.w * rect.h
        if (size < smallest) {
          smallest = size
          best = note
        }
      }
    }
    return best
  }, [])

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!area || event.button !== 0) return
    const box = pageRef.current?.getBoundingClientRect()
    if (!box) return
    // En un PDF escaneado no hay texto que arrastrar, así que el arrastre
    // simple queda libre para dibujar el rectángulo.
    event.preventDefault()
    pageRef.current?.setPointerCapture(event.pointerId)
    const point = { x: (event.clientX - box.x) / box.width, y: (event.clientY - box.y) / box.height }
    dragRef.current = point
    setMarquee({ ...point, w: 0, h: 0 })
  }

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const from = dragRef.current
    const box = pageRef.current?.getBoundingClientRect()
    if (!from || !box) return
    const x = Math.min(1, Math.max(0, (event.clientX - box.x) / box.width))
    const y = Math.min(1, Math.max(0, (event.clientY - box.y) / box.height))
    setMarquee({
      x: Math.min(from.x, x),
      y: Math.min(from.y, y),
      w: Math.abs(x - from.x),
      h: Math.abs(y - from.y),
    })
  }

  const onPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    dragRef.current = null
    pageRef.current?.releasePointerCapture?.(event.pointerId)

    if (drag && marquee) {
      setMarquee(null)
      if (marquee.w >= MIN_AREA.w && marquee.h >= MIN_AREA.h) {
        const box = screenBox([marquee])
        if (box) onArea(pageNumber, marquee, box)
        return
      }
    }
    if (event.button !== 0) return

    // Con selección activa manda el popover de subrayado, no el clic. En
    // escritorio se pregunta al navegador; con el dedo la selección es nuestra
    // y lo que hay que mirar es el borrador que `useTouchSelect` acaba de
    // abrir, en el mismo `pointerup` y un paso antes que esto.
    const selection = window.getSelection()
    if (selection && !selection.isCollapsed) return
    if (useAnnotations.getState().draft?.kind === 'text') return

    const hit = hitTest(event.clientX, event.clientY)
    if (!hit) return
    const box = screenBox(hit.rects)
    if (box) onPick(hit.id, box)
  }

  const frame = marquee ?? pending
  const width = Math.max(1, Math.floor(size.width * scale))
  const height = Math.max(1, Math.floor(size.height * scale))

  return (
    <div
      ref={pageRef}
      data-page={pageNumber}
      aria-label={`Página ${pageNumber}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      className={`pdf-page relative rounded-paper bg-paper shadow-paper ${
        area ? 'cursor-crosshair' : 'cursor-text'
      }`}
      style={{ width, height, ['--total-scale-factor' as string]: scale * userUnit }}
    >
      {active ? (
        <>
          <canvas
            ref={canvasRef}
            className="pdf-canvas absolute inset-0 size-full rounded-paper"
          />
          <HighlightLayer notes={painted} selected={selected} />
          {/* Los renglones los pone `touchSelect` a mano; React solo reserva
              la caja. Va encima de los subrayados y debajo de la capa de
              texto, que es donde el navegador pinta la selección de siempre. */}
          <div ref={selRef} aria-hidden className="sel-layer pointer-events-none absolute inset-0" />
          <div ref={textRef} className="textLayer" />
          {/* Los tiradores de los extremos, encima de la capa de texto para
              que no los tape ningún renglón. Los pone `touchSelect`, igual que
              los renglones marcados, y por el mismo motivo. */}
          <div
            ref={gripRef}
            aria-hidden
            className="grip-layer pointer-events-none absolute inset-0 z-[3]"
          />
          {frame ? (
            <div
              aria-hidden
              className="pointer-events-none absolute z-[2] rounded-[2px] border border-dashed border-accent bg-accent-soft"
              style={{
                left: pct(frame.x),
                top: pct(frame.y),
                width: pct(frame.w),
                height: pct(frame.h),
              }}
            />
          ) : null}
        </>
      ) : null}
    </div>
  )
}
