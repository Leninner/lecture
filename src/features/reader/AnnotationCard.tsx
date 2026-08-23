import { useEffect, useState } from 'react'
import { NoteIcon, TrashIcon, UnlinkIcon } from '../../components/icons'
import type { AnnotationRecord } from '../../lib/db'
import { formatWhen } from '../../lib/format'
import { highlightDot } from '../../lib/highlights'

interface AnnotationCardProps {
  note: AnnotationRecord
  active: boolean
  /** Sin ratón no hay hover: las acciones tienen que estar siempre a la vista
   *  o serían inalcanzables. */
  touch: boolean
  onOpen: (note: AnnotationRecord) => void
  onEdit: (id: string) => void
  onRemove: (id: string) => void
}

export function AnnotationCard({
  note,
  active,
  touch,
  onOpen,
  onEdit,
  onRemove,
}: AnnotationCardProps) {
  // Quitar en dos toques, como en la biblioteca: el primero arma el botón.
  const [armed, setArmed] = useState(false)

  useEffect(() => {
    if (!armed) return
    const timer = window.setTimeout(() => setArmed(false), 3500)
    return () => window.clearTimeout(timer)
  }, [armed])

  const area = note.quote === null

  return (
    <article
      onMouseLeave={() => setArmed(false)}
      className={`group/note relative rounded-panel bg-sunken p-3.5 shadow-hair transition-shadow duration-150 ease-out ${
        active ? 'ring-1 ring-accent' : ''
      }`}
    >
      <button
        type="button"
        onClick={() => onOpen(note)}
        aria-label={`Ir a la anotación de la página ${note.page}`}
        className="flex w-full gap-2.5 rounded-tip text-left outline-offset-2"
      >
        <span
          aria-hidden
          className="w-[3px] shrink-0 rounded-full"
          style={{ background: note.orphaned ? 'var(--c-hl-orphan-line)' : highlightDot(note.color) }}
        />
        {area ? (
          <span className="text-label text-ink-3">Resaltado por área</span>
        ) : (
          <span className="font-read text-label leading-[1.6] text-ink-2">{note.quote}</span>
        )}
      </button>

      {note.note ? (
        <p className="mt-2.5 rounded-btn bg-note px-[11px] py-2.5 text-meta leading-[1.55] whitespace-pre-wrap text-ink shadow-hair">
          {note.note}
        </p>
      ) : null}

      {note.orphaned ? (
        <p className="mt-2.5 flex items-center gap-1.5 text-eyebrow text-ink-4">
          <UnlinkIcon className="size-3.5 shrink-0" />
          Sin anclaje: se muestra donde estaba
        </p>
      ) : null}

      {/* Las acciones van en el pie y no flotando sobre la cita: en táctil
          están siempre visibles y ahí no tapan nada. */}
      <div className="mt-2.5 flex min-h-7 items-center gap-2">
        <span className="text-eyebrow text-ink-4">{formatWhen(note.updatedAt)}</span>
        <span className="flex-1" />
        <div
          className={`flex gap-1 transition-opacity duration-150 ease-out ${
            touch || armed
              ? 'opacity-100'
              : 'opacity-0 group-hover/note:opacity-100 group-focus-within/note:opacity-100'
          }`}
        >
          <button
            type="button"
            onClick={() => onEdit(note.id)}
            aria-label={note.note ? 'Editar la nota' : 'Añadir una nota'}
            className="grid size-7 place-items-center rounded-ctl text-ink-4 transition-colors duration-150 ease-out hover:bg-fill hover:text-ink"
          >
            <NoteIcon className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={() => (armed ? onRemove(note.id) : setArmed(true))}
            aria-label={armed ? 'Confirmar quitar la anotación' : 'Quitar la anotación'}
            className={`flex h-7 items-center gap-1 rounded-ctl px-1.5 text-eyebrow font-semibold transition-colors duration-150 ease-out ${
              armed ? 'bg-danger text-white' : 'text-ink-4 hover:bg-fill hover:text-danger'
            }`}
          >
            {armed ? 'Quitar' : <TrashIcon className="size-3.5" />}
          </button>
        </div>
      </div>
    </article>
  )
}
