import { useEffect, useState } from 'react'
import { CloseIcon, PlusIcon } from '../../components/icons'
import {
  type CollectionRecord,
  createCollection,
  softDeleteCollection,
  updateCollection,
} from '../../lib/db'
import { HIGHLIGHTS, highlightDot } from '../../lib/highlights'

interface CollectionsPanelProps {
  collections: readonly CollectionRecord[]
  counts: Map<string, number>
}

function Row({ collection, count }: { collection: CollectionRecord; count: number }) {
  const [armed, setArmed] = useState(false)
  // El nombre guardado siembra el campo; la fila se remonta al renombrarse
  // (la `key` lleva el nombre), así que no hace falta sincronizarlo a mano.
  const [name, setName] = useState(collection.name)

  useEffect(() => {
    if (!armed) return
    const timer = window.setTimeout(() => setArmed(false), 3500)
    return () => window.clearTimeout(timer)
  }, [armed])

  // El color se elige pulsando el punto: rota por los cinco. Un selector con
  // cinco puntos por fila sería más ruido que los cinco colores que hay.
  const nextColor = () => {
    const at = HIGHLIGHTS.findIndex((h) => h.id === collection.color)
    void updateCollection(collection.id, {
      color: HIGHLIGHTS[(at + 1) % HIGHLIGHTS.length]!.id,
    })
  }

  return (
    <div
      onMouseLeave={() => setArmed(false)}
      className="flex items-center gap-3 border-b border-hairline px-3.5 py-2.5 last:border-b-0"
    >
      <button
        type="button"
        onClick={nextColor}
        aria-label={`Cambiar el color de ${collection.name}`}
        className="size-[13px] shrink-0 rounded-full ring-1 ring-inset ring-hairline transition-transform duration-150 ease-out hover:scale-110"
        style={{ background: highlightDot(collection.color) }}
      />
      <input
        value={name}
        aria-label={`Nombre de ${collection.name}`}
        maxLength={40}
        onChange={(event) => setName(event.target.value)}
        onBlur={() => {
          const trimmed = name.trim()
          if (!trimmed || trimmed === collection.name) return setName(collection.name)
          void updateCollection(collection.id, { name: trimmed })
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur()
          if (event.key === 'Escape') {
            setName(collection.name)
            event.currentTarget.blur()
          }
        }}
        className="min-w-0 flex-1 rounded-ctl bg-transparent px-1.5 py-1 text-label font-semibold tracking-[-0.01em] text-ink outline-none transition-colors duration-150 ease-out hover:bg-fill focus:bg-fill"
      />
      <span className="tnum shrink-0 text-meta text-ink-4">
        {count === 1 ? '1 libro' : `${count} libros`}
      </span>
      <button
        type="button"
        onClick={() => (armed ? void softDeleteCollection(collection.id) : setArmed(true))}
        aria-label={
          armed ? `Confirmar borrar la colección ${collection.name}` : `Borrar la colección ${collection.name}`
        }
        className={`flex h-7 shrink-0 items-center rounded-ctl px-1.5 text-eyebrow font-semibold transition-colors duration-150 ease-out ${
          armed ? 'bg-danger text-white' : 'text-ink-dim hover:text-danger'
        }`}
      >
        {armed ? 'Borrar' : <CloseIcon className="size-3.5" />}
      </button>
    </div>
  )
}

export function CollectionsPanel({ collections, counts }: CollectionsPanelProps) {
  const [name, setName] = useState('')

  return (
    <div className="flex flex-col gap-2.5">
      {collections.length === 0 ? (
        <p className="rounded-panel bg-sunken px-3.5 py-4 text-meta text-ink-3">
          Todavía no hay colecciones. Crea una y arrastra libros a su fila.
        </p>
      ) : (
        <div className="flex flex-col overflow-hidden rounded-panel bg-sunken">
          {collections.map((collection) => (
            <Row
              key={`${collection.id}:${collection.name}`}
              collection={collection}
              count={counts.get(collection.id) ?? 0}
            />
          ))}
        </div>
      )}

      <form
        onSubmit={(event) => {
          event.preventDefault()
          const trimmed = name.trim()
          if (!trimmed) return
          setName('')
          void createCollection(trimmed, HIGHLIGHTS[collections.length % HIGHLIGHTS.length]!.id)
        }}
        className="flex items-center gap-2"
      >
        <input
          value={name}
          aria-label="Nombre de la nueva colección"
          placeholder="Nueva colección"
          maxLength={40}
          onChange={(event) => setName(event.target.value)}
          className="min-w-0 flex-1 rounded-ctl bg-fill px-2.5 py-[7px] text-label font-medium text-ink outline-none transition-colors duration-150 ease-out hover:bg-fill-hover placeholder:text-ink-4"
        />
        <button
          type="submit"
          disabled={name.trim().length === 0}
          className="flex h-[32px] items-center gap-1.5 rounded-ctl bg-fill px-3 text-label font-semibold text-ink transition-colors duration-150 ease-out hover:bg-fill-hover disabled:opacity-40"
        >
          <PlusIcon className="size-4" />
          Crear
        </button>
      </form>

      <p className="text-meta leading-[1.55] text-ink-3">
        Borrar una colección no borra los libros: solo deshace la agrupación.
      </p>
    </div>
  )
}
