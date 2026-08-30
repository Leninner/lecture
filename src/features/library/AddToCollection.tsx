import { useEffect, useRef, useState } from 'react'
import { CheckIcon, PlusIcon } from '../../components/icons'
import { type CollectionRecord, createCollection, setMembership } from '../../lib/db'
import { HIGHLIGHTS, highlightDot } from '../../lib/highlights'

interface AddToCollectionProps {
  docIds: readonly string[]
  collections: readonly CollectionRecord[]
  /** collectionId → cuántos de los documentos elegidos ya están dentro. */
  memberCount: Map<string, number>
  onClose: () => void
}

/** Casillas y no botones de radio: el sentido de las colecciones planas es que
 *  un libro pueda estar en varias, y una lista de radios diría lo contrario. */
export function AddToCollection({
  docIds,
  collections,
  memberCount,
  onClose,
}: AddToCollectionProps) {
  const root = useRef<HTMLDivElement>(null)
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const field = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) onClose()
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [onClose])

  useEffect(() => {
    if (creating) field.current?.focus()
  }, [creating])

  const label =
    docIds.length === 1 ? '1 documento' : `${docIds.length} documentos`

  return (
    <div
      ref={root}
      role="dialog"
      aria-label="Añadir a colección"
      className="w-[288px] origin-bottom animate-pop overflow-hidden rounded-card bg-panel shadow-popover"
    >
      <div className="flex flex-col gap-0.5 px-4 pt-3.5 pb-2.5">
        <h2 className="text-label font-semibold">Añadir a colección</h2>
        <p className="text-meta text-ink-3">{label}. Puede estar en varias a la vez.</p>
      </div>

      <div className="flex max-h-[248px] flex-col gap-px overflow-y-auto px-2 pb-2">
        {collections.length === 0 ? (
          <p className="px-2 py-2 text-meta text-ink-3">Todavía no hay ninguna colección.</p>
        ) : null}

        {collections.map((collection) => {
          const inside = memberCount.get(collection.id) ?? 0
          const all = inside === docIds.length
          const some = inside > 0 && !all
          return (
            <button
              key={collection.id}
              type="button"
              role="checkbox"
              aria-checked={some ? 'mixed' : all}
              onClick={() => void setMembership(docIds, collection.id, !all)}
              className="flex h-[34px] items-center gap-2.5 rounded-btn px-2 text-left transition-colors duration-150 ease-out hover:bg-fill"
            >
              <span
                className={`grid size-[18px] shrink-0 place-items-center rounded-[5px] ${
                  all || some
                    ? 'bg-accent text-white'
                    : 'ring-[1.5px] ring-inset ring-outline'
                }`}
              >
                {all ? <CheckIcon className="size-3" /> : null}
                {some ? <span className="h-0.5 w-2 rounded-full bg-white" /> : null}
              </span>
              <span
                className="size-[9px] shrink-0 rounded-full ring-1 ring-inset ring-hairline"
                style={{ background: highlightDot(collection.color) }}
              />
              <span className="flex-1 truncate text-label font-medium">{collection.name}</span>
            </button>
          )
        })}
      </div>

      <div className="h-px bg-hairline" />

      {creating ? (
        <form
          onSubmit={(event) => {
            event.preventDefault()
            const trimmed = name.trim()
            setCreating(false)
            setName('')
            if (!trimmed) return
            void createCollection(
              trimmed,
              HIGHLIGHTS[collections.length % HIGHLIGHTS.length]!.id,
            ).then((created) => setMembership(docIds, created.id, true))
          }}
          className="flex items-center gap-2.5 px-3.5 py-2.5"
        >
          <PlusIcon className="size-[15px] shrink-0 text-ink-4" />
          <input
            ref={field}
            value={name}
            aria-label="Nombre de la nueva colección"
            placeholder="Nombre de la colección"
            maxLength={40}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                setName('')
                setCreating(false)
              }
            }}
            className="min-w-0 flex-1 bg-transparent text-label font-medium text-ink outline-none placeholder:text-ink-dim"
          />
        </form>
      ) : (
        <button
          type="button"
          onClick={() => setCreating(true)}
          className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-label text-ink-3 transition-colors duration-150 ease-out hover:text-ink-2"
        >
          <PlusIcon className="size-[15px] shrink-0" />
          Nueva colección…
        </button>
      )}
    </div>
  )
}
