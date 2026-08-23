import { useCallback, useEffect, useRef, useState } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { type PageSize, renderPageImage } from '../../lib/pdf'
import { useReader } from '../../store/reader'
import { enqueueThumb, readThumb, thumbKey, writeThumb } from './thumbCache'

const FALLBACK: PageSize = { width: 612, height: 792 }
/** Ancho de render: el hueco son 188 px, el doble aguanta pantallas retina. */
const THUMB_WIDTH = 300

interface ThumbProps {
  pdf: PDFDocumentProxy
  docId: string
  pageNumber: number
  size: PageSize
  active: boolean
  render: boolean
  onSelect: (page: number) => void
  register: (el: HTMLElement) => () => void
}

function Thumb({ pdf, docId, pageNumber, size, active, render, onSelect, register }: ThumbProps) {
  const key = thumbKey(docId, pageNumber)
  const [url, setUrl] = useState<string | null>(() => readThumb(key))
  const button = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!render || url) return
    let live = true
    void enqueueThumb(async () => {
      if (!live) return
      const image = await renderPageImage(pdf, pageNumber, THUMB_WIDTH)
      if (!image) return
      writeThumb(key, image.dataUrl)
      if (live) setUrl(image.dataUrl)
    })
    return () => {
      live = false
    }
  }, [render, url, pdf, pageNumber, key])

  useEffect(() => {
    if (active) button.current?.scrollIntoView({ block: 'nearest' })
  }, [active])

  return (
    <button
      ref={button}
      type="button"
      aria-label={`Ir a la página ${pageNumber}`}
      aria-current={active ? 'true' : undefined}
      onClick={() => onSelect(pageNumber)}
      className="flex flex-col items-center gap-1.5 outline-none"
    >
      <span
        ref={register}
        data-page={pageNumber}
        className={`block w-full overflow-hidden rounded-lg bg-paper shadow-thumb transition-shadow duration-150 ease-out ${
          active ? 'ring-2 ring-accent' : ''
        }`}
        style={{ aspectRatio: `${size.width} / ${size.height}` }}
      >
        {url ? (
          <img src={url} alt="" decoding="async" className="pdf-thumb size-full object-cover" />
        ) : null}
      </span>
      <span
        className={`tnum text-eyebrow tracking-normal normal-case ${
          active ? 'font-semibold text-ink' : 'text-ink-4'
        }`}
      >
        {pageNumber}
      </span>
    </button>
  )
}

export function Thumbnails() {
  const pdf = useReader((s) => s.pdf)
  const docId = useReader((s) => s.docId)
  const pageCount = useReader((s) => s.pageCount)
  const sizes = useReader((s) => s.sizes)
  const baseSize = useReader((s) => s.baseSize)
  const page = useReader((s) => s.page)
  const goToPage = useReader((s) => s.goToPage)

  const scroller = useRef<HTMLDivElement>(null)
  const observer = useRef<IntersectionObserver | null>(null)
  const nodes = useRef(new Set<HTMLElement>())
  const [seen, setSeen] = useState<ReadonlySet<number>>(() => new Set())

  // Un solo observador para toda la columna: uno por miniatura sería un
  // observador por página del documento.
  useEffect(() => {
    const root = scroller.current
    if (!root) return
    const io = new IntersectionObserver(
      (entries) => {
        const arrived: number[] = []
        for (const entry of entries) {
          if (entry.isIntersecting) arrived.push(Number((entry.target as HTMLElement).dataset.page))
        }
        if (arrived.length === 0) return
        setSeen((current) => {
          if (arrived.every((n) => current.has(n))) return current
          const next = new Set(current)
          for (const n of arrived) next.add(n)
          return next
        })
      },
      { root, rootMargin: '320px 0px' },
    )
    observer.current = io
    for (const node of nodes.current) io.observe(node)
    return () => {
      io.disconnect()
      observer.current = null
    }
  }, [])

  const register = useCallback((el: HTMLElement) => {
    nodes.current.add(el)
    observer.current?.observe(el)
    return () => {
      nodes.current.delete(el)
      observer.current?.unobserve(el)
    }
  }, [])

  if (!pdf || !docId) return null

  return (
    <div
      ref={scroller}
      className="-mx-1 flex flex-1 flex-col gap-3 overflow-y-auto px-1 pb-1"
    >
      {Array.from({ length: pageCount }, (_, i) => i + 1).map((n) => (
        <Thumb
          key={n}
          pdf={pdf}
          docId={docId}
          pageNumber={n}
          size={sizes[n - 1] ?? baseSize ?? FALLBACK}
          active={n === page}
          render={seen.has(n)}
          onSelect={goToPage}
          register={register}
        />
      ))}
    </div>
  )
}
