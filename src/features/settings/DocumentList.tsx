import { useEffect, useState } from 'react'
import { CloseIcon, PageIcon } from '../../components/icons'
import type { DocumentRecord } from '../../lib/db'
import { formatBytes } from '../../lib/format'

interface DocumentListProps {
  documents: readonly DocumentRecord[]
  counts: Map<string, number>
  onRemove: (id: string) => void
}

function Row({
  doc,
  notes,
  onRemove,
}: {
  doc: DocumentRecord
  notes: number
  onRemove: (id: string) => void
}) {
  // Quitar en dos toques, el mismo gesto que en las tarjetas de la biblioteca.
  const [armed, setArmed] = useState(false)

  useEffect(() => {
    if (!armed) return
    const timer = window.setTimeout(() => setArmed(false), 3500)
    return () => window.clearTimeout(timer)
  }, [armed])

  return (
    <div
      onMouseLeave={() => setArmed(false)}
      className="flex items-center gap-3 border-b border-hairline px-3.5 py-3 last:border-b-0"
    >
      <span className="grid h-8 w-[26px] shrink-0 place-items-center overflow-hidden rounded-[4px] bg-paper shadow-hair">
        {doc.coverThumb ? (
          <img src={doc.coverThumb} alt="" className="size-full object-cover object-top" />
        ) : (
          <PageIcon className="size-3.5 text-ink-dim" />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-label font-semibold tracking-[-0.01em]">
          {doc.title}
        </span>
        <span className="block text-eyebrow tracking-normal normal-case text-ink-4">
          {formatBytes(doc.byteSize)} ·{' '}
          {notes === 0 ? 'sin anotaciones' : `${notes} ${notes === 1 ? 'anotación' : 'anotaciones'}`}
        </span>
      </span>
      <button
        type="button"
        onClick={() => (armed ? onRemove(doc.id) : setArmed(true))}
        aria-label={armed ? `Confirmar quitar ${doc.title}` : `Quitar ${doc.title}`}
        className={`flex h-7 shrink-0 items-center rounded-ctl px-1.5 text-eyebrow font-semibold transition-colors duration-150 ease-out ${
          armed ? 'bg-danger text-white' : 'text-ink-dim hover:text-danger'
        }`}
      >
        {armed ? 'Quitar' : <CloseIcon className="size-3.5" />}
      </button>
    </div>
  )
}

export function DocumentList({ documents, counts, onRemove }: DocumentListProps) {
  if (documents.length === 0) {
    return (
      <p className="rounded-panel bg-sunken px-3.5 py-4 text-meta text-ink-3">
        Todavía no has añadido ningún PDF.
      </p>
    )
  }

  return (
    <div className="flex flex-col overflow-hidden rounded-panel bg-sunken">
      {documents.map((doc) => (
        <Row key={doc.id} doc={doc} notes={counts.get(doc.id) ?? 0} onRemove={onRemove} />
      ))}
    </div>
  )
}
