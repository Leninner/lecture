import { useLayoutEffect, useRef, useState } from 'react'
import { CheckIcon, CopyIcon, NoteIcon, TrashIcon } from '../../components/icons'
import { Tooltip } from '../../components/Tooltip'
import { HIGHLIGHTS, highlightDot } from '../../lib/highlights'
import { useAnnotations } from '../../store/annotations'

/** Aire entre la selección y el popover. */
const GAP = 10
/** Margen mínimo contra el borde de la ventana. */
const MARGIN = 8

/** Flotante sobre la selección (pantalla 03). Va `fixed` y fuera del scroller:
 *  `.textLayer` tiene `overflow: clip` y ahí dentro se recortaría. */
export function HighlightPopover() {
  const draft = useAnnotations((s) => s.draft)
  const lastColor = useAnnotations((s) => s.color)
  const copied = useAnnotations((s) => s.copied)
  const apply = useAnnotations((s) => s.apply)
  const addNote = useAnnotations((s) => s.addNote)
  const copyQuote = useAnnotations((s) => s.copyQuote)
  const remove = useAnnotations((s) => s.remove)

  const ref = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState<{ left: number; top: number } | null>(null)

  const box = draft?.box ?? null

  // Se mide ya pintado y se recoloca antes de que el navegador dibuje: si no
  // cabe encima de la selección, se pasa debajo, y siempre dentro de la ventana.
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || !box) {
      setAt(null)
      return
    }
    const { width, height } = el.getBoundingClientRect()
    let top = box.y - height - GAP
    if (top < MARGIN) top = Math.min(box.bottom + GAP, window.innerHeight - height - MARGIN)
    const left = Math.min(
      Math.max(MARGIN, box.x + box.width / 2 - width / 2),
      window.innerWidth - width - MARGIN,
    )
    setAt({ left, top: Math.max(MARGIN, top) })
  }, [box])

  if (!draft || !box) return null

  const editing = draft.kind === 'edit'
  const current = editing ? draft.color : lastColor

  return (
    <div
      ref={ref}
      data-annotations-ui
      role="toolbar"
      aria-label={editing ? 'Anotación' : 'Subrayar la selección'}
      className="fixed z-50 flex animate-pop items-center gap-2.5 rounded-panel bg-surface px-3 py-2.5 shadow-popover"
      style={{
        left: at?.left ?? box.x,
        top: at?.top ?? box.y,
        visibility: at ? 'visible' : 'hidden',
      }}
    >
      <div className="flex gap-2">
        {HIGHLIGHTS.map((highlight) => (
          <Tooltip key={highlight.id} label={highlight.label} keys={highlight.shortcut}>
            <button
              type="button"
              aria-label={`${editing ? 'Cambiar a' : 'Subrayar en'} ${highlight.label.toLowerCase()}`}
              aria-pressed={editing ? highlight.id === current : undefined}
              onClick={() => void apply(highlight.id)}
              className="size-[22px] rounded-full ring-1 ring-black/5 transition-transform duration-150 ease-out hover:scale-110"
              style={{
                background: highlightDot(highlight.id),
                boxShadow:
                  highlight.id === current
                    ? '0 0 0 1px var(--c-surface), 0 0 0 3px var(--c-accent)'
                    : undefined,
              }}
            />
          </Tooltip>
        ))}
      </div>

      <span aria-hidden className="h-5 w-px bg-hairline" />

      <Tooltip label={editing ? 'Editar nota' : 'Añadir nota'}>
        <button
          type="button"
          aria-label={editing ? 'Editar nota' : 'Añadir nota'}
          onClick={() => void addNote()}
          className="grid size-[26px] place-items-center rounded-ctl bg-fill text-ink-2 transition-colors duration-150 ease-out hover:bg-fill-hover hover:text-ink"
        >
          <NoteIcon className="size-[15px]" />
        </button>
      </Tooltip>

      {editing ? (
        <Tooltip label="Quitar subrayado">
          <button
            type="button"
            aria-label="Quitar subrayado"
            onClick={() => void remove(draft.id)}
            className="grid size-[26px] place-items-center rounded-ctl bg-fill text-ink-2 transition-colors duration-150 ease-out hover:bg-danger-soft hover:text-danger"
          >
            <TrashIcon className="size-[15px]" />
          </button>
        </Tooltip>
      ) : null}

      {draft.kind === 'area' ? null : (
        <Tooltip label={copied ? 'Copiado' : 'Copiar cita'}>
          <button
            type="button"
            aria-label="Copiar cita"
            onClick={() => void copyQuote()}
            className={`grid size-[26px] place-items-center rounded-ctl transition-colors duration-150 ease-out ${
              copied
                ? 'bg-accent-soft text-accent-ink'
                : 'bg-fill text-ink-2 hover:bg-fill-hover hover:text-ink'
            }`}
          >
            {copied ? <CheckIcon className="size-[15px]" /> : <CopyIcon className="size-[15px]" />}
          </button>
        </Tooltip>
      )}
    </div>
  )
}
