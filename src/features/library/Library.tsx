import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { PlusIcon } from '../../components/icons'
import { Segmented } from '../../components/Segmented'
import { useMediaQuery } from '../../components/useMediaQuery'
import {
  annotationCounts,
  type CollectionRecord,
  type DocumentRecord,
  listCollections,
  listDocuments,
  membershipsByDoc,
  setMembership,
  softDeleteDocument,
  toggleFavorite,
} from '../../lib/db'
import { readStorageStatus, type StorageStatus } from '../../lib/storage'
import { useImports } from '../../store/imports'
import { type LibraryNav, navCollectionId, useLibrary } from '../../store/library'
import { CollectionChips } from './CollectionChips'
import { DeleteDialog } from './DeleteDialog'
import { DocumentCard } from './DocumentCard'
import { DocumentRow } from './DocumentRow'
import { DropZone } from './DropZone'
import { ImportQueue } from './ImportQueue'
import { LibrarySidebar, type SmartCount } from './LibrarySidebar'
import { SelectionBar } from './SelectionBar'
import { StorageNotice } from './StorageNotice'
import { useFileDrop } from './useFileDrop'

/** Por debajo de esto la barra lateral se lleva media pantalla; las mismas
 *  secciones pasan a una fila de píldoras que se desliza. */
const SHELF = '(min-width: 1024px)'

/** Constantes de módulo: si se crearan en el render, cada `useMemo` que las
 *  mira se recalcularía siempre y no memorizaría nada. */
const NO_COLLECTIONS: CollectionRecord[] = []
const NO_MEMBERS = new Map<string, string[]>()

const TITLES: Record<string, string> = {
  todos: 'Todos los libros',
  leyendo: 'Leyendo ahora',
  favoritos: 'Favoritos',
  sinabrir: 'Sin empezar',
}

const matches = (doc: DocumentRecord, nav: LibraryNav, cols: readonly string[]): boolean => {
  if (nav === 'todos') return true
  if (nav === 'leyendo') return doc.openedAt !== null && doc.progress < 1
  if (nav === 'favoritos') return doc.favorite === true
  if (nav === 'sinabrir') return doc.openedAt === null
  return cols.includes(nav.slice(4))
}

export function Library() {
  const docs = useLiveQuery(() => listDocuments(), [])
  const notes = useLiveQuery(() => annotationCounts(), [])
  const collections = useLiveQuery(() => listCollections(), [])
  const members = useLiveQuery(() => membershipsByDoc(), [])
  const jobs = useImports((s) => s.jobs)
  const importFiles = useImports((s) => s.importFiles)
  const [storage, setStorage] = useState<StorageStatus | null>(null)
  const [dropTarget, setDropTarget] = useState<string | null>(null)
  const [removing, setRemoving] = useState<readonly string[]>([])
  const picker = useRef<HTMLInputElement>(null)
  const wide = useMediaQuery(SHELF)

  const nav = useLibrary((s) => s.nav)
  const setNav = useLibrary((s) => s.setNav)
  const view = useLibrary((s) => s.view)
  const setView = useLibrary((s) => s.setView)
  const selection = useLibrary((s) => s.selection)
  const toggle = useLibrary((s) => s.toggle)
  const clear = useLibrary((s) => s.clear)

  const handleFiles = useCallback(
    (files: File[]) => {
      void importFiles(files)
    },
    [importFiles],
  )

  const dragging = useFileDrop(handleFiles)

  const count = docs?.length ?? 0
  useEffect(() => {
    void readStorageStatus().then(setStorage)
  }, [count, jobs.length])

  // Esc deshace la selección esté donde esté el foco: es el gesto de macOS y
  // la barra flotante no tiene por qué estar enfocada para responder.
  useEffect(() => {
    if (selection.length === 0) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') clear()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [selection.length, clear])

  const live = collections ?? NO_COLLECTIONS
  const byDoc = members ?? NO_MEMBERS

  const smart: SmartCount = useMemo(() => {
    const all = docs ?? []
    return {
      todos: all.length,
      leyendo: all.filter((d) => matches(d, 'leyendo', [])).length,
      favoritos: all.filter((d) => d.favorite === true).length,
      sinabrir: all.filter((d) => d.openedAt === null).length,
    }
  }, [docs])

  const perCollection = useMemo(() => {
    const counts = new Map<string, number>()
    for (const doc of docs ?? []) {
      for (const id of byDoc.get(doc.id) ?? []) counts.set(id, (counts.get(id) ?? 0) + 1)
    }
    return counts
  }, [docs, byDoc])

  // Si se borra la colección abierta, la sección vuelve a «Todos» en vez de
  // quedarse enseñando una lista vacía de algo que ya no existe.
  const openCollection = navCollectionId(nav)
  useEffect(() => {
    if (!openCollection || !collections) return
    if (!collections.some((c) => c.id === openCollection)) setNav('todos')
  }, [openCollection, collections, setNav])

  const shown = useMemo(
    () => (docs ?? []).filter((doc) => matches(doc, nav, byDoc.get(doc.id) ?? [])),
    [docs, nav, byDoc],
  )

  const memberCount = useMemo(() => {
    const counts = new Map<string, number>()
    for (const docId of selection) {
      for (const id of byDoc.get(docId) ?? []) counts.set(id, (counts.get(id) ?? 0) + 1)
    }
    return counts
  }, [selection, byDoc])

  const chipsFor = useCallback(
    (docId: string): CollectionRecord[] => {
      const ids = byDoc.get(docId) ?? []
      return live.filter((c) => ids.includes(c.id))
    },
    [byDoc, live],
  )

  const onToggle = useCallback(
    (docId: string, additive: boolean) => {
      if (!additive && selection.length > 0 && !selection.includes(docId)) {
        useLibrary.setState({ selection: [docId] })
        return
      }
      toggle(docId)
    },
    [selection, toggle],
  )

  // Hasta que Dexie responde no se sabe si la biblioteca está vacía; pintar
  // el estado vacío y cambiarlo un frame después daría un salto feo.
  if (docs === undefined) return null

  const empty = docs.length === 0 && jobs.length === 0
  const title = openCollection
    ? (live.find((c) => c.id === openCollection)?.name ?? 'Colección')
    : TITLES[nav]!

  const picking = (
    <input
      ref={picker}
      type="file"
      accept="application/pdf,.pdf"
      multiple
      className="sr-only"
      onChange={(event) => {
        const files = Array.from(event.target.files ?? [])
        event.target.value = ''
        if (files.length > 0) handleFiles(files)
      }}
    />
  )

  const grid = (
    <div className="grid grid-cols-2 gap-[22px] sm:grid-cols-3 xl:grid-cols-4">
      {shown.map((doc) => (
        <DocumentCard
          key={doc.id}
          doc={doc}
          notes={notes?.get(doc.id) ?? 0}
          selected={selection.includes(doc.id)}
          selecting={selection.length > 0}
          onToggle={onToggle}
          onFavorite={(id) => void toggleFavorite(id)}
          onRemove={(id) => setRemoving([id])}
        />
      ))}

      <button
        type="button"
        onClick={() => picker.current?.click()}
        className="flex flex-col gap-2.5 text-left opacity-55 transition-opacity duration-150 ease-out hover:opacity-100"
      >
        <span className="grid aspect-4/5 place-items-center rounded-panel border-[1.5px] border-dashed border-outline text-ink-dim">
          <PlusIcon className="size-6" />
        </span>
        <span className="text-label text-ink-3">Añadir otro</span>
      </button>
    </div>
  )

  const list = (
    <div className="flex flex-col gap-px">
      {/* Cabecera de columnas: sin ella las rayas de «sin progreso» y los
          recuentos quedan sueltos y no se sabe qué son. */}
      <div className="flex items-center gap-3.5 px-3 pb-2 eyebrow" aria-hidden="true">
        <span className="w-[26px]" />
        <span className="flex-1">Título</span>
        <span className="hidden w-[204px] lg:block">Colecciones</span>
        <span className="hidden w-[84px] text-right sm:block">Notas</span>
        <span className="w-[96px] text-right">Progreso</span>
        <span className="hidden w-[104px] text-right md:block">Abierto</span>
        <span className="w-7" />
      </div>
      {shown.map((doc) => (
        <DocumentRow
          key={doc.id}
          doc={doc}
          notes={notes?.get(doc.id) ?? 0}
          chips={chipsFor(doc.id)}
          selected={selection.includes(doc.id)}
          selecting={selection.length > 0}
          onToggle={onToggle}
          onRemove={(id) => setRemoving([id])}
        />
      ))}
    </div>
  )

  const results =
    shown.length === 0 ? (
      <p className="rounded-panel bg-fill px-4 py-8 text-center text-label text-ink-3">
        {openCollection
          ? 'Esta colección está vacía. Arrastra un libro sobre su fila, o márcalo y usa «Añadir a…».'
          : 'Aquí no hay ningún libro todavía.'}
      </p>
    ) : view === 'grid' ? (
      grid
    ) : (
      list
    )

  const header = (
    <div className="mb-5 flex items-center gap-3">
      <h1 className="text-title font-semibold tracking-[-0.02em]">{title}</h1>
      <p className="tnum text-label text-ink-4">
        {shown.length === 1 ? '1 libro' : `${shown.length} libros`}
      </p>
      <span className="flex-1" />
      <Segmented
        value={view}
        onChange={setView}
        label="Cómo se ven los libros"
        options={[
          { value: 'grid', label: 'Rejilla' },
          { value: 'list', label: 'Lista' },
        ]}
      />
    </div>
  )

  const removingDocs = docs.filter((d) => removing.includes(d.id))
  const deleting =
    removingDocs.length > 0 ? (
      <DeleteDialog
        docs={removingDocs}
        notes={removingDocs.reduce((sum, d) => sum + (notes?.get(d.id) ?? 0), 0)}
        onCancel={() => setRemoving([])}
        onConfirm={() => {
          for (const doc of removingDocs) void softDeleteDocument(doc.id)
          setRemoving([])
          clear()
        }}
      />
    ) : null

  const body = (
    <>
      <DropZone dragging={dragging} onFiles={handleFiles} standalone={empty} />
      <ImportQueue jobs={jobs} />
      <StorageNotice status={storage} />
      {empty ? null : (
        <section className={empty ? '' : 'mt-7'}>
          {header}
          {results}
        </section>
      )}
      {picking}
      {deleting}
    </>
  )

  if (!wide) {
    return (
      <>
        <main
          className={`mx-auto w-full max-w-[720px] px-4 ${
            empty ? 'flex min-h-[calc(100dvh-52px)] flex-col justify-center pb-24' : 'pt-6 pb-24'
          }`}
        >
          {empty ? null : (
            <CollectionChips collections={live} counts={smart} perCollection={perCollection} />
          )}
          {body}
        </main>
        {selection.length > 0 ? (
          <SelectionBar
            selection={selection}
            collections={live}
            memberCount={memberCount}
            openCollection={openCollection}
            onRemove={setRemoving}
          />
        ) : null}
      </>
    )
  }

  return (
    <>
      <div className="flex h-dvh overflow-hidden bg-canvas">
        <LibrarySidebar
          collections={live}
          counts={smart}
          perCollection={perCollection}
          dropTarget={dropTarget}
          onDragOver={setDropTarget}
          onDropOn={(collectionId) => {
            setDropTarget(null)
            const ids = selection.length > 0 ? selection : []
            if (ids.length === 0) return
            void setMembership(ids, collectionId, true)
            clear()
          }}
        />
        {/* `relative` no es decorativo: sin él, los `input.sr-only` (que son
            `position: absolute`) se cuelgan del bloque inicial en vez de este
            panel, y su posición al final de una lista larga estira el alto del
            documento. Eso le daba a la ventana una segunda barra de scroll
            junto a la del panel. */}
        <main className="relative mr-4 mb-4 flex-1 overflow-y-auto rounded-card border border-hairline bg-sunken px-9 pt-8 pb-14">
          <div className="mx-auto w-full max-w-[1000px]">{body}</div>
        </main>
      </div>
      {selection.length > 0 ? (
        <SelectionBar
          selection={selection}
          collections={live}
          memberCount={memberCount}
          openCollection={openCollection}
          onRemove={setRemoving}
        />
      ) : null}
    </>
  )
}
