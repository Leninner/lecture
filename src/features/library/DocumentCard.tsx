import { useEffect, useState } from 'react'
import { CheckIcon, CloseIcon, PageIcon, StarIcon } from '../../components/icons'
import type { DocumentRecord } from '../../lib/db'
import { formatBytes, formatNotes, formatPages, formatPercent, formatWhen } from '../../lib/format'
import { readerHref } from '../../store/route'

interface DocumentCardProps {
  doc: DocumentRecord
  /** Anotaciones vivas del documento; 0 no se pinta. */
  notes: number
  selected: boolean
  /** Hay algo seleccionado: entonces un clic normal marca en vez de abrir. */
  selecting: boolean
  onToggle: (docId: string, additive: boolean) => void
  onRemove: (id: string) => void
  onFavorite: (id: string) => void
}

export function DocumentCard({
  doc,
  notes,
  selected,
  selecting,
  onToggle,
  onRemove,
  onFavorite,
}: DocumentCardProps) {
  // Quitar es en dos toques en vez de un diálogo: el primero arma el botón,
  // el segundo confirma, y se desarma solo si el usuario se va.
  const [armed, setArmed] = useState(false)

  useEffect(() => {
    if (!armed) return
    const timer = window.setTimeout(() => setArmed(false), 3500)
    return () => window.clearTimeout(timer)
  }, [armed])

  const opened = doc.openedAt !== null
  const status = opened ? formatPercent(doc.progress) : 'Sin abrir'
  const when = formatWhen(doc.openedAt ?? doc.createdAt)

  return (
    <article
      className="group/card relative flex flex-col"
      onMouseLeave={() => setArmed(false)}
      draggable
      onDragStart={(event) => {
        // Arrastrar una tarjeta no marcada arrastra solo esa; si la selección
        // ya la incluye, van todas.
        if (!selected) onToggle(doc.id, false)
        event.dataTransfer.effectAllowed = 'copy'
        event.dataTransfer.setData('text/plain', doc.id)
      }}
    >
      {/* El enlace envuelve la tarjeta entera menos los botones sueltos, que
          van encima: un botón dentro de un enlace no es HTML válido. */}
      <a
        href={readerHref(doc.id)}
        className="flex flex-col gap-2.5 rounded-panel outline-offset-4"
        aria-label={`Abrir ${doc.title}`}
        onClick={(event) => {
          const additive = event.metaKey || event.ctrlKey || event.shiftKey
          if (!additive && !selecting) return
          event.preventDefault()
          onToggle(doc.id, additive)
        }}
      >
        <span
          className={`block aspect-4/5 overflow-hidden rounded-panel bg-surface transition-transform duration-200 ease-out group-hover/card:-translate-y-0.5 ${
            selected ? 'ring-[2.5px] ring-accent' : 'shadow-card'
          }`}
        >
          {doc.coverThumb ? (
            <img
              src={doc.coverThumb}
              alt=""
              loading="lazy"
              decoding="async"
              className="size-full object-cover object-top"
            />
          ) : (
            <span className="grid size-full place-items-center text-ink-dim">
              <PageIcon className="size-8" />
            </span>
          )}
        </span>

        <h3
          className="line-clamp-2 text-label font-semibold tracking-[-0.01em]"
          title={`${doc.title} · ${formatPages(doc.pageCount)} · ${formatBytes(doc.byteSize)}`}
        >
          {doc.title}
        </h3>
        <p className="tnum text-meta text-ink-4">
          {status} · {when}
          {notes > 0 ? ` · ${formatNotes(notes)}` : ''}
        </p>
        <span className="block h-[3px] overflow-hidden rounded-full bg-track">
          <span
            className="block h-full rounded-full bg-accent transition-[width] duration-200 ease-out"
            style={{ width: `${Math.round(doc.progress * 100)}%` }}
          />
        </span>
      </a>

      {/* Un clic normal abre el libro, que es lo que uno viene a hacer. Para
          marcarlo está la casilla —o ⌘ sobre la tarjeta, para quien lo sepa—;
          sin ella no habría manera de seleccionar en una pantalla táctil. */}
      <button
        type="button"
        onClick={() => onToggle(doc.id, true)}
        aria-pressed={selected}
        aria-label={selected ? `Deseleccionar ${doc.title}` : `Seleccionar ${doc.title}`}
        className={`absolute top-2 left-2 grid size-[22px] place-items-center rounded-full transition-opacity duration-150 ease-out focus-visible:opacity-100 ${
          selected
            ? 'bg-accent text-white opacity-100 shadow-hair'
            : 'bg-panel/85 text-transparent opacity-0 shadow-hair ring-[1.5px] ring-outline ring-inset backdrop-blur-[12px] group-hover/card:opacity-100'
        }`}
      >
        <CheckIcon className="size-3.5" />
      </button>

      <div className="absolute top-2 right-2 flex gap-1.5">
        <button
          type="button"
          onClick={() => onFavorite(doc.id)}
          aria-pressed={doc.favorite ?? false}
          aria-label={doc.favorite ? `Quitar ${doc.title} de favoritos` : `Marcar ${doc.title} como favorito`}
          className={`grid size-7 place-items-center rounded-full bg-panel/85 shadow-hair backdrop-blur-[12px] transition-opacity duration-150 ease-out focus-visible:opacity-100 ${
            doc.favorite
              ? 'text-accent opacity-100'
              : 'text-ink-2 opacity-0 group-hover/card:opacity-100 hover:text-ink'
          }`}
        >
          <StarIcon className={`size-3.5 ${doc.favorite ? 'fill-current' : ''}`} />
        </button>

        <button
          type="button"
          onClick={() => (armed ? onRemove(doc.id) : setArmed(true))}
          aria-label={armed ? `Confirmar quitar ${doc.title}` : `Quitar ${doc.title}`}
          className={`flex h-7 items-center gap-1 rounded-full px-2 text-eyebrow font-semibold shadow-hair backdrop-blur-[12px] transition-[opacity,background-color] duration-150 ease-out focus-visible:opacity-100 ${
            armed
              ? 'bg-danger text-white opacity-100'
              : 'bg-panel/85 text-ink-2 opacity-0 group-hover/card:opacity-100 hover:text-ink'
          }`}
        >
          {armed ? 'Quitar' : <CloseIcon className="size-3.5" />}
        </button>
      </div>
    </article>
  )
}
