import { useEffect, useRef, useState } from 'react'
import type { DocumentRecord } from '../../lib/db'

interface DeleteDialogProps {
  docs: readonly DocumentRecord[]
  /** Anotaciones vivas de esos documentos, sumadas. */
  notes: number
  onCancel: () => void
  onConfirm: () => void
}

/** Eliminar un libro se lleva sus anotaciones, así que se pregunta dos veces:
 *  la primera dice qué se pierde y la segunda pide confirmarlo. */
export function DeleteDialog({ docs, notes, onCancel, onConfirm }: DeleteDialogProps) {
  const [sure, setSure] = useState(false)
  const cancel = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    cancel.current?.focus()
    // En captura y cortando la propagación: Esc cierra el diálogo y nada más,
    // sin deshacer de paso la selección de la biblioteca.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      onCancel()
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => document.removeEventListener('keydown', onKeyDown, true)
  }, [onCancel])

  const one = docs.length === 1
  const what = one ? `«${docs[0]!.title}»` : `${docs.length} libros`
  const lost =
    notes === 1
      ? 'También se borrará su anotación.'
      : `También se borrarán sus ${notes > 1 ? `${notes} ` : ''}anotaciones.`

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onCancel()
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="delete-title"
        aria-describedby="delete-body"
        className="flex w-full max-w-[360px] animate-pop flex-col gap-4 rounded-card bg-panel p-5 shadow-popover"
      >
        <div className="flex flex-col gap-1.5">
          <h2 id="delete-title" className="text-lead font-semibold break-words">
            {sure ? '¿Seguro?' : `¿Eliminar ${what}?`}
          </h2>
          <p id="delete-body" className="text-label text-ink-3">
            {sure ? 'No se puede deshacer.' : lost}
          </p>
        </div>
        <div className="flex gap-2">
          <button
            ref={cancel}
            type="button"
            onClick={onCancel}
            className="h-9 flex-1 rounded-btn bg-fill text-label font-semibold text-ink transition-colors duration-150 ease-out hover:bg-fill-hover"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => (sure ? onConfirm() : setSure(true))}
            className={`h-9 flex-1 rounded-btn text-label font-semibold transition-colors duration-150 ease-out ${
              sure ? 'bg-danger text-white' : 'bg-danger-soft text-danger'
            }`}
          >
            {sure ? 'Sí, eliminar' : 'Eliminar'}
          </button>
        </div>
      </div>
    </div>
  )
}
