import { useState } from 'react'
import { CloseIcon, PlusIcon, StarIcon, TrashIcon } from '../../components/icons'
import { type CollectionRecord, setMembership, softDeleteDocument, toggleFavorite } from '../../lib/db'
import { useLibrary } from '../../store/library'
import { AddToCollection } from './AddToCollection'

interface SelectionBarProps {
  selection: readonly string[]
  collections: readonly CollectionRecord[]
  memberCount: Map<string, number>
  /** Id de la colección abierta: dentro de una, «Quitar» la saca de ahí y no
   *  borra el documento, que es lo que uno espera al estar mirándola. */
  openCollection: string | null
}

const action =
  'flex h-[30px] items-center gap-1.5 rounded-btn px-3 text-label font-medium transition-colors duration-150 ease-out'

/** Barra flotante al estilo macOS: aparece solo con algo seleccionado y se va
 *  con Esc o con la ✕. Nunca reserva sitio en el layout. */
export function SelectionBar({
  selection,
  collections,
  memberCount,
  openCollection,
}: SelectionBarProps) {
  const clear = useLibrary((s) => s.clear)
  const [adding, setAdding] = useState(false)
  const [armed, setArmed] = useState(false)

  const count = selection.length
  const label = count === 1 ? '1 seleccionado' : `${count} seleccionados`

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-7 z-40 flex flex-col items-center gap-2.5">
      {adding ? (
        <div className="pointer-events-auto">
          <AddToCollection
            docIds={selection}
            collections={collections}
            memberCount={memberCount}
            onClose={() => setAdding(false)}
          />
        </div>
      ) : null}

      <div
        role="toolbar"
        aria-label={label}
        className="pointer-events-auto flex h-11 animate-fade-up items-center gap-1.5 rounded-panel bg-tooltip pr-2 pl-4 shadow-popover"
      >
        <span className="tnum text-label font-semibold text-tooltip-fg">{label}</span>
        <span className="mx-1.5 h-5 w-px bg-white/15" />

        <button
          type="button"
          onClick={() => setAdding((v) => !v)}
          aria-expanded={adding}
          className={`${action} bg-white/14 text-tooltip-fg hover:bg-white/22`}
        >
          <PlusIcon className="size-[15px]" />
          Añadir a…
        </button>

        <button
          type="button"
          onClick={() => {
            for (const id of selection) void toggleFavorite(id)
          }}
          className={`${action} text-tooltip-key hover:text-tooltip-fg`}
        >
          <StarIcon className="size-[15px]" />
          Favorito
        </button>

        <button
          type="button"
          onClick={() => {
            if (openCollection) {
              void setMembership(selection, openCollection, false)
              clear()
              return
            }
            if (!armed) return setArmed(true)
            for (const id of selection) void softDeleteDocument(id)
            setArmed(false)
            clear()
          }}
          className={`${action} ${
            armed ? 'bg-danger text-white' : 'text-tooltip-key hover:text-tooltip-fg'
          }`}
        >
          <TrashIcon className="size-[15px]" />
          {openCollection ? 'Quitar de aquí' : armed ? 'Confirmar' : 'Quitar'}
        </button>

        <button
          type="button"
          onClick={clear}
          aria-label="Deshacer la selección"
          className="grid size-[30px] place-items-center rounded-btn text-tooltip-key transition-colors duration-150 ease-out hover:text-tooltip-fg"
        >
          <CloseIcon className="size-[15px]" />
        </button>
      </div>
    </div>
  )
}
