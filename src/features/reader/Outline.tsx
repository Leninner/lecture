import { useMemo } from 'react'
import { OutlineIcon } from '../../components/icons'
import { Spinner } from '../../components/Spinner'
import { useReader } from '../../store/reader'
import { sectionAt } from './sections'
import { useSections } from './useSections'

export function Outline() {
  const outline = useReader((s) => s.outline)
  const page = useReader((s) => s.page)
  const goToOutline = useReader((s) => s.goToOutline)
  // Las mismas secciones que agrupan las anotaciones: los destinos se resuelven
  // una vez por documento y no una vez por consumidor.
  const sections = useSections()

  // La entrada activa es la última que empieza en esta página o antes. El 1 es
  // «hasta el pie de la hoja»: lo que se está viendo entra entero.
  const activeId = useMemo(
    () => sectionAt(sections ?? [], page, 1)?.id ?? null,
    [sections, page],
  )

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
