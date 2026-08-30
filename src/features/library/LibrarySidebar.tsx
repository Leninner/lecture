import { useEffect, useRef, useState } from 'react'
import {
  BooksIcon,
  PageIcon,
  PlusIcon,
  ReadingIcon,
  SearchIcon,
  SettingsIcon,
  StarIcon,
} from '../../components/icons'
import { ThemeControl } from '../../components/ThemeControl'
import { type CollectionRecord, createCollection } from '../../lib/db'
import { HIGHLIGHTS, highlightDot } from '../../lib/highlights'
import { type LibraryNav, useLibrary } from '../../store/library'
import { usePalette } from '../../store/palette'
import { useRoute } from '../../store/route'

export interface SmartCount {
  todos: number
  leyendo: number
  favoritos: number
  sinabrir: number
}

interface LibrarySidebarProps {
  collections: readonly CollectionRecord[]
  counts: SmartCount
  /** Cuántos documentos vivos hay en cada colección. */
  perCollection: Map<string, number>
  /** Documentos que se están arrastrando encima de una fila, si los hay. */
  dropTarget: string | null
  onDropOn: (collectionId: string) => void
  onDragOver: (collectionId: string | null) => void
}

const SMART: ReadonlyArray<{
  id: LibraryNav
  label: string
  key: keyof SmartCount
  Icon: typeof BooksIcon
}> = [
  { id: 'todos', label: 'Todos los libros', key: 'todos', Icon: BooksIcon },
  { id: 'leyendo', label: 'Leyendo ahora', key: 'leyendo', Icon: ReadingIcon },
  { id: 'favoritos', label: 'Favoritos', key: 'favoritos', Icon: StarIcon },
  { id: 'sinabrir', label: 'Sin empezar', key: 'sinabrir', Icon: PageIcon },
]

const row =
  'flex h-8 w-full items-center gap-2.5 rounded-btn px-2.5 text-left transition-colors duration-150 ease-out'

/** Alta de una colección en la propia barra: un campo que aparece donde va a
 *  quedar la fila. Un diálogo para escribir una palabra es demasiado ceremonia. */
function NewCollection({ colorIndex }: { colorIndex: number }) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const field = useRef<HTMLInputElement>(null)
  // Enter envía el formulario y, al desmontarse el campo, el navegador dispara
  // además su `blur`: sin este cerrojo la colección se crearía dos veces.
  const sent = useRef(false)
  const setNav = useLibrary((s) => s.setNav)

  useEffect(() => {
    if (!open) return
    sent.current = false
    field.current?.focus()
  }, [open])

  const commit = async () => {
    if (sent.current) return
    sent.current = true
    const trimmed = name.trim()
    setOpen(false)
    setName('')
    if (!trimmed) return
    // El color rota por los cinco del subrayado según cuántas haya: dos
    // colecciones seguidas nunca salen del mismo color.
    const created = await createCollection(trimmed, HIGHLIGHTS[colorIndex % HIGHLIGHTS.length]!.id)
    setNav(`col:${created.id}`)
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`${row} text-ink-3 hover:bg-fill hover:text-ink-2`}
      >
        <PlusIcon className="size-[15px] shrink-0" />
        <span className="text-label font-medium">Nueva colección</span>
      </button>
    )
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        void commit()
      }}
      className="flex h-8 items-center gap-2.5 rounded-btn bg-surface px-2.5 shadow-hair"
    >
      <PlusIcon className="size-[15px] shrink-0 text-ink-4" />
      <input
        ref={field}
        value={name}
        aria-label="Nombre de la nueva colección"
        placeholder="Universidad"
        maxLength={40}
        onChange={(event) => setName(event.target.value)}
        onBlur={() => void commit()}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            setName('')
            setOpen(false)
          }
        }}
        className="min-w-0 flex-1 bg-transparent text-label font-medium text-ink outline-none placeholder:text-ink-dim"
      />
    </form>
  )
}

export function LibrarySidebar({
  collections,
  counts,
  perCollection,
  dropTarget,
  onDropOn,
  onDragOver,
}: LibrarySidebarProps) {
  const nav = useLibrary((s) => s.nav)
  const setNav = useLibrary((s) => s.setNav)
  const go = useRoute((s) => s.go)
  const openPalette = usePalette((s) => s.toggle)

  return (
    <header className="flex w-[244px] shrink-0 flex-col gap-4 px-3 pt-1 pb-4 pl-[18px]">
      <div className="flex items-center gap-2.5 px-2">
        <span className="grid size-[22px] place-items-center rounded-tip bg-ink font-display text-[12px] text-canvas">
          XI
        </span>
        <span className="text-lead font-semibold tracking-[-0.015em]">Lecture XI</span>
      </div>

      <button
        type="button"
        onClick={() => openPalette(true)}
        className="flex h-8 items-center gap-2 rounded-btn bg-fill px-2.5 text-ink-3 transition-colors duration-150 ease-out hover:bg-fill-hover"
      >
        <SearchIcon className="size-[15px]" />
        <span className="flex-1 text-left text-label">Buscar</span>
        <span className="tnum text-eyebrow tracking-normal normal-case text-ink-4">⌘K</span>
      </button>

      <nav className="flex flex-col gap-0.5" aria-label="Filtros de la biblioteca">
        {SMART.map(({ id, label, key, Icon }) => {
          const active = nav === id
          return (
            <button
              key={id}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => setNav(id)}
              className={`${row} ${
                active ? 'bg-surface text-ink shadow-hair' : 'text-ink-2 hover:bg-fill'
              }`}
            >
              <Icon className={`size-[15px] shrink-0 ${active ? 'text-accent' : 'text-ink-3'}`} />
              <span className={`flex-1 text-label ${active ? 'font-semibold' : 'font-medium'}`}>
                {label}
              </span>
              <span className="tnum text-meta text-ink-4">{counts[key]}</span>
            </button>
          )
        })}
      </nav>

      <div className="flex flex-col gap-0.5">
        <h2 className="px-2.5 pb-1.5 eyebrow">Colecciones</h2>

        {collections.map((collection) => {
          const active = nav === `col:${collection.id}`
          const over = dropTarget === collection.id
          return (
            <button
              key={collection.id}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => setNav(`col:${collection.id}`)}
              onDragOver={(event) => {
                event.preventDefault()
                onDragOver(collection.id)
              }}
              onDragLeave={() => onDragOver(null)}
              onDrop={(event) => {
                event.preventDefault()
                onDropOn(collection.id)
              }}
              className={`${row} ${
                over
                  ? 'bg-accent-soft text-ink ring-[1.5px] ring-accent'
                  : active
                    ? 'bg-surface text-ink shadow-hair'
                    : 'text-ink-2 hover:bg-fill'
              }`}
            >
              <span className="grid w-[15px] shrink-0 place-items-center">
                <span
                  className="size-[9px] rounded-full ring-1 ring-inset ring-hairline"
                  style={{ background: highlightDot(collection.color) }}
                />
              </span>
              <span
                className={`flex-1 truncate text-label ${active ? 'font-semibold' : 'font-medium'}`}
              >
                {collection.name}
              </span>
              <span className="tnum text-meta text-ink-4">
                {perCollection.get(collection.id) ?? 0}
              </span>
            </button>
          )
        })}

        <NewCollection colorIndex={collections.length} />
      </div>

      <div className="flex-1" />

      <div className="flex flex-col gap-0.5">
        <div className="mx-2.5 mb-1.5 h-px bg-hairline" />
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => go({ name: 'settings' })}
            className={`${row} flex-1 text-ink-2 hover:bg-fill`}
          >
            <SettingsIcon className="size-[15px] shrink-0 text-ink-3" />
            <span className="flex-1 text-label font-medium">Ajustes</span>
          </button>
          <ThemeControl placement="top" />
        </div>
        <p
          className="flex items-center gap-2.5 px-2.5 py-1.5 text-meta text-ink-3"
          title="Los documentos y las notas no salen de este navegador"
        >
          <span className="grid w-[15px] shrink-0 place-items-center">
            <span className="size-1.5 rounded-full bg-accent" />
          </span>
          Todo local
        </p>
      </div>
    </header>
  )
}
