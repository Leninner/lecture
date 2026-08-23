import { useEffect, useMemo, useState } from 'react'
import { OutlineIcon } from '../../components/icons'
import { Spinner } from '../../components/Spinner'
import { destinationPage } from '../../lib/pdf'
import { useReader } from '../../store/reader'

export function Outline() {
  const pdf = useReader((s) => s.pdf)
  const outline = useReader((s) => s.outline)
  const page = useReader((s) => s.page)
  const goToOutline = useReader((s) => s.goToOutline)
  const [pages, setPages] = useState<ReadonlyMap<string, number>>(() => new Map())

  // Los destinos se resuelven de una vez al abrir la pestaña: hace falta la
  // página de cada entrada para saber cuál está leyendo el usuario.
  useEffect(() => {
    if (!pdf || !outline || outline.length === 0) return
    let live = true
    void (async () => {
      const resolved = new Map<string, number>()
      for (const entry of outline) {
        const target = await destinationPage(pdf, entry.dest)
        if (!live) return
        if (target !== null) resolved.set(entry.id, target)
      }
      if (live) setPages(resolved)
    })()
    return () => {
      live = false
    }
  }, [pdf, outline])

  const activeId = useMemo(() => {
    if (!outline) return null
    let best: string | null = null
    let bestPage = 0
    for (const entry of outline) {
      const target = pages.get(entry.id)
      if (target !== undefined && target <= page && target >= bestPage) {
        best = entry.id
        bestPage = target
      }
    }
    return best
  }, [outline, pages, page])

  if (outline === null) {
    return (
      <div className="flex flex-1 items-center justify-center text-ink-4">
        <Spinner className="size-4" />
      </div>
    )
  }

  if (outline.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2.5 px-4 text-center">
        <OutlineIcon className="size-6 text-ink-dim" />
        <p className="text-label font-semibold tracking-[-0.01em]">Sin índice</p>
        <p className="text-meta leading-relaxed text-ink-3">
          Este PDF no trae marcadores. Usa las miniaturas para moverte.
        </p>
      </div>
    )
  }

  return (
    <nav className="-mx-1 flex flex-1 flex-col gap-0.5 overflow-y-auto px-1 pb-1">
      {outline.map((entry) => {
        const active = entry.id === activeId
        return (
          <button
            key={entry.id}
            type="button"
            onClick={() => void goToOutline(entry)}
            aria-current={active ? 'true' : undefined}
            style={{ paddingLeft: 8 + Math.min(entry.depth, 4) * 12 }}
            className={`rounded-ctl py-[7px] pr-2 text-left text-label leading-snug transition-colors duration-150 ease-out ${
              active
                ? 'bg-accent-soft font-semibold text-accent-ink'
                : 'text-ink-3 hover:bg-fill hover:text-ink-2'
            } ${entry.italic ? 'italic' : ''}`}
          >
            {entry.title}
          </button>
        )
      })}
    </nav>
  )
}
