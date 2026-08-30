import type { CollectionRecord } from '../../lib/db'
import { highlightDot } from '../../lib/highlights'
import { type LibraryNav, useLibrary } from '../../store/library'
import type { SmartCount } from './LibrarySidebar'

interface CollectionChipsProps {
  collections: readonly CollectionRecord[]
  counts: SmartCount
  perCollection: Map<string, number>
}

const SMART: ReadonlyArray<{ id: LibraryNav; label: string; key: keyof SmartCount }> = [
  { id: 'todos', label: 'Todos', key: 'todos' },
  { id: 'leyendo', label: 'Leyendo', key: 'leyendo' },
  { id: 'favoritos', label: 'Favoritos', key: 'favoritos' },
  { id: 'sinabrir', label: 'Sin empezar', key: 'sinabrir' },
]

/** La barra lateral, plegada para el pulgar. Mismo modelo y cero navegación:
 *  no hay que entrar en ninguna carpeta para volver a salir. */
export function CollectionChips({ collections, counts, perCollection }: CollectionChipsProps) {
  const nav = useLibrary((s) => s.nav)
  const setNav = useLibrary((s) => s.setNav)

  const chip = (id: LibraryNav, label: string, count: number, dot?: string) => {
    const active = nav === id
    return (
      <button
        key={id}
        type="button"
        aria-current={active ? 'page' : undefined}
        onClick={() => setNav(id)}
        className={`flex h-11 shrink-0 items-center gap-2 rounded-full px-4 text-label transition-colors duration-150 ease-out ${
          active
            ? 'bg-ink font-semibold text-canvas'
            : 'bg-surface font-medium text-ink-2 ring-1 ring-hairline ring-inset'
        }`}
      >
        {dot ? (
          <span
            className="size-2 shrink-0 rounded-full ring-1 ring-inset ring-hairline"
            style={{ background: dot }}
          />
        ) : null}
        <span className="whitespace-nowrap">{label}</span>
        <span className="tnum text-meta opacity-60">{count}</span>
      </button>
    )
  }

  return (
    <nav
      aria-label="Filtros de la biblioteca"
      className="-mx-4 mb-5 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {SMART.map((s) => chip(s.id, s.label, counts[s.key]))}
      {collections.map((c) =>
        chip(`col:${c.id}`, c.name, perCollection.get(c.id) ?? 0, highlightDot(c.color)),
      )}
    </nav>
  )
}
