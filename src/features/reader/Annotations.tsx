import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDownIcon, SearchIcon } from '../../components/icons'
import { exportDocument } from '../../lib/backup'
import { useMediaQuery } from '../../components/useMediaQuery'
import type { AnnotationRecord } from '../../lib/db'
import { HIGHLIGHTS, highlightDot } from '../../lib/highlights'
import { fold } from '../../lib/search'
import { useAnnotations } from '../../store/annotations'
import { useReader } from '../../store/reader'
import { useSidePanel } from '../../store/sidePanel'
import { AnnotationCard } from './AnnotationCard'
import { AreaBadge } from './AreaBadge'
import { NoteEditor } from './NoteEditor'
import { type Section, sectionAt } from './sections'
import { useNotes } from './useNotes'
import { useSections } from './useSections'

/** Un tramo de la lista bajo una misma cabecera: la sección del índice donde
 *  cae, o la página cuando el PDF no trae índice o la anotación va antes de la
 *  primera entrada (portada, resumen, agradecimientos). */
interface Group {
  key: string
  title: string
  page: number
  section: Section | null
  notes: AnnotationRecord[]
}

/** Dónde empieza la anotación dentro de su página: el borde de arriba del rect
 *  más alto. Con eso se desempatan dos secciones de la misma hoja. */
function topOf(note: AnnotationRecord): number {
  let top = Infinity
  for (const rect of note.rects) top = Math.min(top, rect.y)
  return Number.isFinite(top) ? top : 0
}

/** Estado vacío de la pantalla 05: tres puntos apagados y una frase que dice
 *  exactamente qué hacer. */
function Empty() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 px-10 text-center">
      <div aria-hidden className="flex gap-1.5">
        {HIGHLIGHTS.slice(0, 3).map((highlight) => (
          <span
            key={highlight.id}
            className="size-[18px] rounded-full opacity-50"
            style={{ background: highlightDot(highlight.id) }}
          />
        ))}
      </div>
      <p className="text-body font-semibold tracking-[-0.01em]">Aún no hay subrayados</p>
      <p className="text-meta leading-[1.55] text-ink-3">
        Selecciona cualquier texto de la página y elige un color. Aparecerá aquí.
      </p>
    </div>
  )
}

/** «Exportar» del design 02. En gris y sin menú cuando no hay nada que sacar,
 *  igual que en la pantalla 05. */
function ExportMenu({ docId, count }: { docId: string | null; count: number }) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const disabled = count === 0 || !docId

  const pick = (format: 'markdown' | 'json') => {
    setOpen(false)
    if (docId) void exportDocument(docId, format)
  }

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={`text-meta font-[550] transition-colors duration-150 ease-out ${
          disabled ? 'cursor-default text-ink-dim' : 'text-accent-ink hover:text-accent-hover'
        }`}
      >
        Exportar
      </button>

      {open ? (
        <div
          role="menu"
          className="absolute top-[calc(100%+6px)] right-0 z-40 w-[206px] origin-top-right animate-pop overflow-hidden rounded-panel bg-panel p-1 shadow-popover"
        >
          {(
            [
              ['markdown', 'Markdown', 'para tus notas'],
              ['json', 'JSON', 'para recuperar'],
            ] as const
          ).map(([format, label, detail]) => (
            <button
              key={format}
              type="button"
              role="menuitem"
              onClick={() => pick(format)}
              className="flex w-full items-baseline gap-2 rounded-btn px-2.5 py-2 text-left text-label text-ink transition-colors duration-100 ease-out hover:bg-fill"
            >
              {label}
              <span className="text-eyebrow tracking-normal whitespace-nowrap normal-case text-ink-4">
                {detail}
              </span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}

function NoResults({ onClear }: { onClear: () => void }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 px-10 text-center">
      <p className="text-body font-semibold tracking-[-0.01em]">Sin resultados</p>
      <button
        type="button"
        onClick={onClear}
        className="h-8 rounded-btn bg-fill px-3 text-meta font-[550] text-ink-2 transition-colors duration-150 ease-out hover:bg-fill-hover hover:text-ink"
      >
        Quitar los filtros
      </button>
    </div>
  )
}

/** Panel derecho de 312 px (pantallas 02 y 05). En móvil lo reutiliza el
 *  bottom sheet con el mismo contenido. «Exportar» es de la fase 4 y por eso
 *  no hay ningún botón que no lleve a ninguna parte. */
export function Annotations() {
  // Sin ratón, o en la maquetación de móvil, las acciones de cada tarjeta se
  // quedan a la vista: en `hover` serían inalcanzables con el dedo.
  const touch = useMediaQuery('(hover: none), (max-width: 767px)')
  const docId = useReader((s) => s.docId)
  const goToPage = useReader((s) => s.goToPage)
  const notes = useNotes(docId)
  const sections = useSections()

  const editing = useAnnotations((s) => s.editing)
  const selected = useAnnotations((s) => s.selected)
  const query = useAnnotations((s) => s.query)
  const colors = useAnnotations((s) => s.colors)
  const setQuery = useAnnotations((s) => s.setQuery)
  const toggleColor = useAnnotations((s) => s.toggleColor)
  const clearFilter = useAnnotations((s) => s.clearFilter)
  const select = useAnnotations((s) => s.select)
  const edit = useAnnotations((s) => s.edit)
  const remove = useAnnotations((s) => s.remove)
  const expanded = useSidePanel((s) => s.notesOpen)
  const toggleNotes = useSidePanel((s) => s.toggleNotes)

  // Filtrar y agrupar en un solo paso: la lista ya viene ordenada por página y
  // por dónde empieza la cita, así que basta con cortar cuando cambia el tramo.
  const { shown, groups } = useMemo(() => {
    const needle = fold(query.trim())
    const shown = (notes ?? []).filter((note) => {
      if (colors.length > 0 && !colors.includes(note.color)) return false
      if (needle === '') return true
      return fold(`${note.quote ?? ''} ${note.note ?? ''}`).includes(needle)
    })

    const groups: Group[] = []
    for (const note of shown) {
      const section = sections && sections.length > 0
        ? sectionAt(sections, note.page, topOf(note))
        : null
      // Sin sección la llave lleva la página: si no, dos tramos de páginas
      // distintas anteriores al primer subtítulo se fundirían en uno.
      const key = section ? `s:${section.id}` : `p:${note.page}`
      const last = groups[groups.length - 1]
      if (last?.key === key) last.notes.push(note)
      else {
        groups.push({
          key,
          title: section ? section.title : `Página ${note.page}`,
          page: note.page,
          section,
          notes: [note],
        })
      }
    }
    return { shown, groups }
  }, [notes, query, colors, sections])

  const open = editing ? notes?.find((note) => note.id === editing) : undefined
  if (open) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <NoteEditor key={open.id} note={open} />
      </div>
    )
  }

  const total = notes?.length ?? 0
  const filtering = query.trim() !== '' || colors.length > 0

  const header = (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={toggleNotes}
        aria-expanded={expanded}
        aria-label={expanded ? 'Plegar anotaciones' : 'Desplegar anotaciones'}
        className="-mx-1.5 -my-1 flex min-w-0 flex-1 items-center gap-2 rounded-btn px-1.5 py-1 text-left transition-colors duration-150 hover:bg-fill"
      >
        <h2 className="text-body font-strong tracking-[-0.01em]">Anotaciones</h2>
        <span className="tnum text-meta text-ink-4">
          {filtering ? `${shown.length} de ${total}` : total}
        </span>
      </button>
      {expanded ? <ExportMenu docId={docId} count={total} /> : null}
      {/* La flecha, siempre al borde: en la misma columna que la de Señas. Es
          un atajo para el ratón; el teclado ya tiene el título. */}
      <button
        type="button"
        tabIndex={-1}
        aria-hidden
        onClick={toggleNotes}
        className="-mr-1.5 -my-1 grid size-7 shrink-0 place-items-center rounded-btn text-ink-3 transition-colors duration-150 hover:bg-fill"
      >
        <ChevronDownIcon className={`size-4 transition-transform duration-200 ${expanded ? '' : 'rotate-180'}`} />
      </button>
    </div>
  )

  // Plegada: solo la cabecera, y el resto del panel para lo de debajo.
  if (!expanded) {
    return (
      <div data-annotations-ui className="flex shrink-0 flex-col px-4 py-3">
        {header}
      </div>
    )
  }

  return (
    <div data-annotations-ui className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-col gap-3 border-b border-hairline px-4 pt-4 pb-3">
        {header}

        <AreaBadge className="self-start" />

        <div className="flex h-[30px] items-center gap-2 rounded-btn bg-fill px-2.5">
          <SearchIcon className="size-3.5 shrink-0 text-ink-4" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Filtrar anotaciones"
            aria-label="Filtrar anotaciones"
            className="min-w-0 flex-1 bg-transparent text-label text-ink outline-none placeholder:text-ink-4"
          />
        </div>

        <div className="flex items-center gap-[7px]">
          {HIGHLIGHTS.map((highlight) => {
            const on = colors.includes(highlight.id)
            return (
              <button
                key={highlight.id}
                type="button"
                aria-label={`Filtrar por ${highlight.label.toLowerCase()}`}
                aria-pressed={on}
                onClick={() => toggleColor(highlight.id)}
                className="size-5 rounded-full transition-transform duration-150 ease-out hover:scale-110"
                style={{
                  background: highlightDot(highlight.id),
                  boxShadow: on
                    ? '0 0 0 2px var(--c-panel), 0 0 0 3.5px var(--c-accent)'
                    : undefined,
                }}
              />
            )
          })}
          <span className="flex-1" />
          <span className="text-eyebrow text-ink-4">1–5</span>
        </div>
      </div>

      {total === 0 ? (
        <Empty />
      ) : shown.length === 0 ? (
        <NoResults onClear={clearFilter} />
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-3.5">
          {groups.map((group, i) => (
            <section key={`${group.key}#${i}`} className="flex flex-col gap-3">
              <h3 className="eyebrow flex items-baseline gap-1.5">
                <span
                  className={`min-w-0 truncate ${
                    group.section ? 'normal-case tracking-normal text-ink-3' : ''
                  }`}
                  title={group.section ? group.title : undefined}
                >
                  {group.title}
                </span>
                {group.section ? (
                  <span className="tnum shrink-0 font-normal tracking-normal normal-case">
                    p. {group.page}
                  </span>
                ) : null}
              </h3>
              {group.notes.map((note) => (
                <AnnotationCard
                  key={note.id}
                  note={note}
                  active={note.id === selected}
                  touch={touch}
                  onOpen={(target) => {
                    select(target.id)
                    goToPage(target.page)
                  }}
                  onEdit={edit}
                  onRemove={(id) => void remove(id)}
                />
              ))}
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
