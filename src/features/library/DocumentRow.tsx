import { CheckIcon, PageIcon, TrashIcon } from '../../components/icons'
import type { CollectionRecord, DocumentRecord } from '../../lib/db'
import { formatBytes, formatPercent, formatWhen } from '../../lib/format'
import { highlightDot } from '../../lib/highlights'
import { readerHref } from '../../store/route'

interface DocumentRowProps {
  doc: DocumentRecord
  notes: number
  chips: readonly CollectionRecord[]
  selected: boolean
  selecting: boolean
  onToggle: (docId: string, additive: boolean) => void
  onRemove: (id: string) => void
}

/** La vista de lista existe para lo que la rejilla no puede enseñar: en qué
 *  colecciones está cada libro, todo a la vez y sin abrir nada. */
export function DocumentRow({
  doc,
  notes,
  chips,
  selected,
  selecting,
  onToggle,
  onRemove,
}: DocumentRowProps) {
  const opened = doc.openedAt !== null

  return (
    <a
      href={readerHref(doc.id)}
      aria-label={`Abrir ${doc.title}`}
      draggable
      onDragStart={(event) => {
        if (!selected) onToggle(doc.id, false)
        event.dataTransfer.effectAllowed = 'copy'
        event.dataTransfer.setData('text/plain', doc.id)
      }}
      onClick={(event) => {
        const additive = event.metaKey || event.ctrlKey || event.shiftKey
        if (!additive && !selecting) return
        event.preventDefault()
        onToggle(doc.id, additive)
      }}
      className={`group/row flex h-[54px] items-center gap-3.5 rounded-field px-3 transition-colors duration-150 ease-out ${
        selected ? 'bg-surface ring-[1.5px] ring-accent' : 'hover:bg-surface hover:shadow-hair'
      }`}
    >
      {/* La miniatura hace de casilla: pulsarla marca la fila, pulsar el resto
          abre el documento. */}
      <span
        role="button"
        tabIndex={0}
        aria-pressed={selected}
        aria-label={selected ? `Deseleccionar ${doc.title}` : `Seleccionar ${doc.title}`}
        onClick={(event) => {
          event.preventDefault()
          event.stopPropagation()
          onToggle(doc.id, true)
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' && event.key !== ' ') return
          event.preventDefault()
          event.stopPropagation()
          onToggle(doc.id, true)
        }}
        className="relative grid h-[34px] w-[26px] shrink-0 place-items-center overflow-hidden rounded-[4px] bg-paper shadow-hair"
      >
        {doc.coverThumb ? (
          <img src={doc.coverThumb} alt="" className="size-full object-cover object-top" />
        ) : (
          <PageIcon className="size-3.5 text-ink-dim" />
        )}
        <span
          className={`absolute inset-0 grid place-items-center transition-opacity duration-150 ease-out ${
            selected ? 'bg-accent text-white opacity-100' : 'bg-ink/45 text-white opacity-0 hover:opacity-100'
          }`}
        >
          <CheckIcon className="size-3" />
        </span>
      </span>

      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-label font-semibold tracking-[-0.01em]">{doc.title}</span>
        <span className="truncate text-eyebrow tracking-normal normal-case text-ink-4">
          {formatBytes(doc.byteSize)}
        </span>
      </span>

      <span className="hidden w-[204px] shrink-0 gap-1.5 lg:flex">
        {chips.slice(0, 2).map((chip) => (
          <span
            key={chip.id}
            className="flex h-[21px] max-w-[96px] items-center gap-1.5 rounded-full bg-fill px-2 text-meta font-medium text-ink-2"
          >
            <span
              className="size-1.5 shrink-0 rounded-full ring-1 ring-inset ring-hairline"
              style={{ background: highlightDot(chip.color) }}
            />
            <span className="truncate">{chip.name}</span>
          </span>
        ))}
        {chips.length > 2 ? (
          <span className="flex h-[21px] items-center px-1 text-meta text-ink-4">
            +{chips.length - 2}
          </span>
        ) : null}
      </span>

      <span className="tnum hidden w-[84px] shrink-0 text-right text-meta text-ink-3 sm:block">
        {notes === 0 ? '—' : notes}
      </span>

      <span className="flex w-[96px] shrink-0 items-center justify-end gap-2">
        <span className="hidden h-[3px] w-[42px] overflow-hidden rounded-full bg-track sm:block">
          <span
            className="block h-full rounded-full bg-accent"
            style={{ width: `${Math.round(doc.progress * 100)}%` }}
          />
        </span>
        <span className="tnum w-8 text-right text-meta text-ink-3">
          {opened ? formatPercent(doc.progress) : '—'}
        </span>
      </span>

      <span className="tnum hidden w-[104px] shrink-0 text-right text-meta text-ink-4 md:block">
        {formatWhen(doc.openedAt ?? doc.createdAt)}
      </span>

      <span
        role="button"
        tabIndex={0}
        aria-label={`Eliminar ${doc.title}`}
        onClick={(event) => {
          event.preventDefault()
          event.stopPropagation()
          onRemove(doc.id)
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' && event.key !== ' ') return
          event.preventDefault()
          event.stopPropagation()
          onRemove(doc.id)
        }}
        className="grid size-7 shrink-0 place-items-center rounded-ctl text-ink-dim transition-colors duration-150 ease-out hover:bg-fill hover:text-danger"
      >
        <TrashIcon className="size-3.5" />
      </span>
    </a>
  )
}
