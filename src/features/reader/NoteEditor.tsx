import { useEffect, useRef, useState } from 'react'
import { CloseIcon } from '../../components/icons'
import type { AnnotationRecord } from '../../lib/db'
import { highlightDot } from '../../lib/highlights'
import { useAnnotations } from '../../store/annotations'

/** Pantalla 04. Ocupa la misma columna que la lista: a 1280 px no caben el
 *  panel lateral, las anotaciones y un editor aparte sin ahogar el papel.
 *
 *  El texto vive en estado local y no se resincroniza desde el registro: la
 *  escritura va con retardo y, si se releyera, el cursor saltaría a mitad de
 *  palabra. Quien la monta la marca con `key={id}` para que cambiar de nota
 *  reinicie el campo. */
export function NoteEditor({ note }: { note: AnnotationRecord }) {
  const setNote = useAnnotations((s) => s.setNote)
  const saving = useAnnotations((s) => s.savingNote)
  const edit = useAnnotations((s) => s.edit)
  const [text, setText] = useState(note.note ?? '')
  const field = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const el = field.current
    if (!el) return
    el.focus()
    el.setSelectionRange(el.value.length, el.value.length)
  }, [])

  return (
    <div data-annotations-ui className="flex h-full min-h-0 flex-col gap-4 p-[18px]">
      <div className="flex items-center gap-2.5">
        <h2 className="text-body font-strong tracking-[-0.01em]">Nota</h2>
        <span className="flex-1" />
        {saving ? (
          <span className="flex animate-fade-in items-center gap-1.5 text-eyebrow font-[550] text-accent-ink">
            <span className="size-[5px] rounded-full bg-accent" />
            Guardando
          </span>
        ) : null}
        <button
          type="button"
          onClick={() => edit(null)}
          aria-label="Cerrar la nota"
          className="grid size-6 shrink-0 place-items-center rounded-ctl bg-fill text-ink-3 transition-colors duration-150 ease-out hover:bg-fill-hover hover:text-ink"
        >
          <CloseIcon className="size-3.5" />
        </button>
      </div>

      <div className="flex gap-2.5 rounded-field bg-inset px-[13px] py-3">
        <span
          aria-hidden
          className="w-[3px] shrink-0 rounded-full"
          style={{ background: highlightDot(note.color) }}
        />
        {note.quote === null ? (
          <span className="text-label text-ink-3">Resaltado por área</span>
        ) : (
          <span className="max-h-28 overflow-y-auto font-read text-label leading-[1.6] text-ink-2">
            {note.quote}
          </span>
        )}
      </div>

      <textarea
        ref={field}
        value={text}
        onChange={(event) => {
          setText(event.target.value)
          setNote(note.id, event.target.value)
        }}
        placeholder="Escribe aquí…"
        aria-label="Nota de la anotación"
        className="min-h-0 flex-1 resize-none bg-transparent text-body leading-[1.6] text-ink outline-none placeholder:text-ink-dim"
      />

      <p className="border-t border-hairline pt-3 text-eyebrow text-ink-4">
        Página {note.page} · guardado automáticamente
      </p>
    </div>
  )
}
