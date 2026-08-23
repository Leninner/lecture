import { useCallback, useEffect, useRef, useState } from 'react'
import { TextLayer } from 'pdfjs-dist'
import type { PDFDocumentProxy, PDFPageProxy, RenderTask } from 'pdfjs-dist'
import { getPageText, type PageText } from '../../lib/pageText'
import { type PageSize, pageSize } from '../../lib/pdf'
import { clearMatches, paintMatches, type TextRange } from './highlight'

interface PageViewProps {
  pdf: PDFDocumentProxy
  pageNumber: number
  scale: number
  size: PageSize
  /** Fuera de la ventana de virtualización solo queda el hueco en blanco. */
  active: boolean
  ranges: readonly TextRange[]
  onSize: (pageNumber: number, size: PageSize) => void
}

interface Job {
  cancelled: boolean
  page: PDFPageProxy | null
  layer: TextLayer | null
  task: RenderTask | null
  /** Los dibujos se numeran: con dos zooms seguidos el lento no pisa al rápido. */
  draws: number
}

// Más de 2× no se distingue en pantalla y cuadruplica la memoria del lienzo.
const maxRatio = 2

export function PageView({ pdf, pageNumber, scale, size, active, ranges, onSize }: PageViewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const textRef = useRef<HTMLDivElement>(null)
  const jobRef = useRef<Job | null>(null)
  const scaleRef = useRef(scale)
  const divsRef = useRef<readonly HTMLElement[]>([])
  const touchedRef = useRef<HTMLElement[]>([])
  const [text, setText] = useState<PageText | null>(null)
  const [userUnit, setUserUnit] = useState(1)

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

    void (async () => {
      const page = await pdf.getPage(pageNumber)
      if (job.cancelled) return
      job.page = page
      setUserUnit(page.userUnit)
      onSize(pageNumber, pageSize(page))
      void draw(job)

      const pageText = await getPageText(pdf, pageNumber)
      const host = textRef.current
      if (job.cancelled || !host) return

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
      setText(pageText)
    })()

    return () => {
      job.cancelled = true
      job.task?.cancel()
      job.layer?.cancel()
      job.page?.cleanup()
      jobRef.current = null
      divsRef.current = []
      touchedRef.current = []
      setText(null)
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
    if (!text) return
    clearMatches(touchedRef.current)
    touchedRef.current = []
    if (ranges.length === 0) return

    const painted = paintMatches(divsRef.current, text, ranges)
    touchedRef.current = painted.touched
    painted.current?.scrollIntoView({ block: 'center', inline: 'nearest' })
  }, [text, ranges])

  const width = Math.max(1, Math.floor(size.width * scale))
  const height = Math.max(1, Math.floor(size.height * scale))

  return (
    <div
      data-page={pageNumber}
      aria-label={`Página ${pageNumber}`}
      className="pdf-page relative rounded-paper bg-paper shadow-paper"
      style={{ width, height, ['--total-scale-factor' as string]: scale * userUnit }}
    >
      {active ? (
        <>
          <canvas
            ref={canvasRef}
            className="pdf-canvas absolute inset-0 size-full rounded-paper"
          />
          <div ref={textRef} className="textLayer" />
        </>
      ) : null}
    </div>
  )
}
