import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { AnnotationRecord, NormRect } from '../../lib/db'
import type { PageSize } from '../../lib/pdf'
import { useAnnotations } from '../../store/annotations'
import { useReader } from '../../store/reader'
import type { TextRange } from './highlight'
import { PageView } from './PageView'
import { useNotes } from './useNotes'

const GAP = 20
/** Un salto a una página la deja pegada al borde, pero no del todo. */
const INSET = 8
/** Páginas de más que se pintan a cada lado de lo que se ve. */
const OVERSCAN = 2
const FALLBACK: PageSize = { width: 612, height: 792 }
const NO_RANGES: TextRange[] = []
const NO_NOTES: AnnotationRecord[] = []

interface Layout {
  offsets: number[]
  heights: number[]
  widest: number
  total: number
}

/** Márgenes del lienzo de lectura: en móvil el papel respira menos. */
const padding = (width: number) => (width < 768 ? { x: 12, y: 16 } : { x: 24, y: 32 })

/** Índice de la página que ocupa una posición vertical del lienzo. */
function pageAt(offsets: number[], heights: number[], top: number): number {
  let low = 0
  let high = offsets.length - 1
  // Por encima de la última página se devuelve la última: pasa al rebotar
  // el scroll al final del documento.
  let found = high
  while (low <= high) {
    const mid = (low + high) >> 1
    if ((offsets[mid] ?? 0) + (heights[mid] ?? 0) + GAP <= top) {
      low = mid + 1
    } else {
      found = mid
      high = mid - 1
    }
  }
  return found
}

export function PageList() {
  const pdf = useReader((s) => s.pdf)
  const pageCount = useReader((s) => s.pageCount)
  const sizes = useReader((s) => s.sizes)
  const baseSize = useReader((s) => s.baseSize)
  const scale = useReader((s) => s.scale)
  const scrollTo = useReader((s) => s.scrollTo)
  const setSpace = useReader((s) => s.setSpace)
  const setVisiblePage = useReader((s) => s.setVisiblePage)
  const notePageSize = useReader((s) => s.notePageSize)
  const matches = useReader((s) => s.search.matches)
  const currentMatch = useReader((s) => s.search.current)
  const docId = useReader((s) => s.docId)
  // Un PDF escaneado no tiene nada que seleccionar: ahí el arrastre dibuja.
  const area = useReader((s) => s.doc?.hasTextLayer === false)
  const notes = useNotes(docId)
  const selected = useAnnotations((s) => s.selected)
  const draft = useAnnotations((s) => s.draft)

  const scroller = useRef<HTMLDivElement>(null)
  const layoutRef = useRef<Layout | null>(null)
  const anchor = useRef<{ index: number; fraction: number } | null>(null)
  const frame = useRef(0)
  const [pad, setPad] = useState(() => padding(window.innerWidth))
  const [range, setRange] = useState({ from: 0, to: 0 })

  const layout = useMemo<Layout>(() => {
    const offsets: number[] = []
    const heights: number[] = []
    let top = pad.y
    let widest = 0
    for (let i = 0; i < pageCount; i++) {
      const size = sizes[i] ?? baseSize ?? FALLBACK
      const height = Math.max(1, Math.floor(size.height * scale))
      offsets.push(top)
      heights.push(height)
      widest = Math.max(widest, Math.floor(size.width * scale))
      top += height + GAP
    }
    return { offsets, heights, widest, total: Math.max(0, top - GAP) + pad.y }
  }, [pageCount, sizes, baseSize, scale, pad])

  const measure = useCallback(() => {
    const el = scroller.current
    if (!el || layout.offsets.length === 0) return
    const top = el.scrollTop
    const { offsets, heights } = layout

    const first = pageAt(offsets, heights, top)
    const last = pageAt(offsets, heights, top + el.clientHeight)
    setRange({
      from: Math.max(0, first - OVERSCAN),
      to: Math.min(offsets.length - 1, last + OVERSCAN),
    })

    // La página «actual» es la que ocupa el primer tercio de la ventana: es
    // donde está mirando quien lee, no en el borde de arriba.
    const index = pageAt(offsets, heights, top + el.clientHeight * 0.35)
    anchor.current = {
      index,
      fraction: ((top - (offsets[index] ?? 0)) / (heights[index] ?? 1)) || 0,
    }
    setVisiblePage(index + 1)
  }, [layout, setVisiblePage])

  const onScroll = useCallback(() => {
    if (frame.current) return
    frame.current = window.requestAnimationFrame(() => {
      frame.current = 0
      measure()
    })
  }, [measure])

  useEffect(() => () => window.cancelAnimationFrame(frame.current), [])

  // El contenedor se lleva el foco al abrir: flechas, espacio, av pág e
  // inicio/fin son entonces el scroll nativo del navegador y no hay que
  // reimplementarlos.
  useEffect(() => {
    scroller.current?.focus({ preventScroll: true })
  }, [])

  // Tamaño disponible para una página: de ahí salen «Ancho» y «Página».
  useEffect(() => {
    const el = scroller.current
    if (!el) return
    let timer = 0
    const apply = () => {
      const next = padding(el.clientWidth)
      setPad((current) => (current.x === next.x && current.y === next.y ? current : next))
      setSpace(el.clientWidth - next.x * 2, el.clientHeight - next.y * 2)
    }
    apply()
    const observer = new ResizeObserver(() => {
      // Con retardo: redimensionar la ventana no debe repintar el lienzo en
      // cada fotograma del arrastre.
      window.clearTimeout(timer)
      timer = window.setTimeout(apply, 140)
    })
    observer.observe(el)
    return () => {
      window.clearTimeout(timer)
      observer.disconnect()
    }
  }, [setSpace])

  // Cada vez que cambia la maquetación hay que recalcular qué se ve.
  useEffect(() => {
    measure()
  }, [measure])

  // Al cambiar el zoom (o al llegar las medidas de páginas lejanas) se
  // recoloca el scroll para que la página que se estaba leyendo no se mueva.
  useLayoutEffect(() => {
    const el = scroller.current
    const held = anchor.current
    if (!el || !held) return
    const top = (layout.offsets[held.index] ?? 0) + held.fraction * (layout.heights[held.index] ?? 0)
    el.scrollTop = Math.max(0, top)
  }, [layout])

  // El layout se lee de una ref: si el salto dependiera de él, cada medida que
  // llega volvería a tirar del scroll en vez de dejar seguir leyendo.
  useLayoutEffect(() => {
    layoutRef.current = layout
  }, [layout])

  useLayoutEffect(() => {
    const el = scroller.current
    const current = layoutRef.current
    if (!el || !scrollTo || !current) return
    const index = scrollTo.page - 1
    const height = current.heights[index] ?? 1
    el.scrollTop = Math.max(0, (current.offsets[index] ?? 0) - INSET)
    anchor.current = { index, fraction: -INSET / height }
  }, [scrollTo])

  const rangesByPage = useMemo(() => {
    const map = new Map<number, TextRange[]>()
    matches.forEach((match, index) => {
      const list = map.get(match.page)
      const range: TextRange = { start: match.start, end: match.end, current: index === currentMatch }
      if (list) list.push(range)
      else map.set(match.page, [range])
    })
    return map
  }, [matches, currentMatch])

  const notesByPage = useMemo(() => {
    const map = new Map<number, AnnotationRecord[]>()
    for (const note of notes ?? NO_NOTES) {
      const list = map.get(note.page)
      if (list) list.push(note)
      else map.set(note.page, [note])
    }
    return map
  }, [notes])

  const byId = useMemo(
    () => new Map((notes ?? NO_NOTES).map((note) => [note.id, note])),
    [notes],
  )

  const onPick = useCallback(
    (id: string, box: DOMRect) => {
      const note = byId.get(id)
      if (!note) return
      const store = useAnnotations.getState()
      store.select(id)
      store.openDraft({ kind: 'edit', id, color: note.color, quote: note.quote, box })
    },
    [byId],
  )

  const onArea = useCallback((pageNumber: number, rect: NormRect, box: DOMRect) => {
    useAnnotations.getState().openDraft({ kind: 'area', page: pageNumber, rect, box })
  }, [])

  const pendingArea = draft?.kind === 'area' ? draft : null
  const contentWidth = layout.widest + pad.x * 2
  // Un poco más allá de lo que se pinta se dejan hojas en blanco: al bajar
  // deprisa se ve papel, no el fondo del lector.
  const first = Math.max(0, range.from - 4)
  const last = Math.min(pageCount - 1, range.to + 4)
  const pages: number[] = []
  for (let i = first; i <= last; i++) pages.push(i)

  return (
    <div
      ref={scroller}
      onScroll={onScroll}
      tabIndex={-1}
      className="relative min-w-0 flex-1 overflow-auto bg-reader outline-none [scrollbar-gutter:stable]"
    >
      <div
        className="relative"
        style={{ height: layout.total, minWidth: '100%', width: contentWidth }}
      >
        {pdf
          ? pages.map((i) => (
              <div
                key={i}
                className="absolute inset-x-0 flex justify-center"
                style={{ top: layout.offsets[i] }}
              >
                <PageView
                  pdf={pdf}
                  pageNumber={i + 1}
                  scale={scale}
                  size={sizes[i] ?? baseSize ?? FALLBACK}
                  active={i >= range.from && i <= range.to}
                  ranges={rangesByPage.get(i + 1) ?? NO_RANGES}
                  notes={notesByPage.get(i + 1) ?? NO_NOTES}
                  selected={selected}
                  pending={pendingArea?.page === i + 1 ? pendingArea.rect : null}
                  area={area}
                  onSize={notePageSize}
                  onPick={onPick}
                  onArea={onArea}
                />
              </div>
            ))
          : null}
      </div>
    </div>
  )
}
