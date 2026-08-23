import { useEffect, useState } from 'react'
import { CloseIcon, PageIcon } from '../../components/icons'
import type { DocumentRecord } from '../../lib/db'
import { formatBytes, formatNotes, formatPages, formatPercent, formatWhen } from '../../lib/format'
import { readerHref } from '../../store/route'

interface DocumentCardProps {
  doc: DocumentRecord
  /** Anotaciones vivas del documento; 0 no se pinta. */
  notes: number
  onRemove: (id: string) => void
}

export function DocumentCard({ doc, notes, onRemove }: DocumentCardProps) {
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
    >
      {/* El enlace envuelve la tarjeta entera menos el botón de quitar, que
          va suelto encima: un botón dentro de un enlace no es HTML válido. */}
      <a
        href={readerHref(doc.id)}
        className="flex flex-col gap-2.5 rounded-panel outline-offset-4"
        aria-label={`Abrir ${doc.title}`}
      >
        <span className="block h-[196px] overflow-hidden rounded-panel bg-surface shadow-card transition-transform duration-200 ease-out group-hover/card:-translate-y-0.5">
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

      <button
        type="button"
        onClick={() => (armed ? onRemove(doc.id) : setArmed(true))}
        aria-label={armed ? `Confirmar quitar ${doc.title}` : `Quitar ${doc.title}`}
        className={`absolute top-2 right-2 flex h-7 items-center gap-1 rounded-full px-2 text-eyebrow font-semibold shadow-hair backdrop-blur-[12px] transition-[opacity,background-color] duration-150 ease-out focus-visible:opacity-100 ${
          armed
            ? 'bg-danger text-white opacity-100'
            : 'bg-panel/80 text-ink-2 opacity-0 group-hover/card:opacity-100 hover:text-ink'
        }`}
      >
        {armed ? 'Quitar' : <CloseIcon className="size-3.5" />}
      </button>
    </article>
  )
}
