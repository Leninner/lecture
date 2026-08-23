import { useCallback, useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { PlusIcon } from '../../components/icons'
import { annotationCounts, listDocuments, softDeleteDocument } from '../../lib/db'
import { readStorageStatus, type StorageStatus } from '../../lib/storage'
import { useImports } from '../../store/imports'
import { DocumentCard } from './DocumentCard'
import { DropZone } from './DropZone'
import { ImportQueue } from './ImportQueue'
import { StorageNotice } from './StorageNotice'
import { useFileDrop } from './useFileDrop'

export function Library() {
  const docs = useLiveQuery(() => listDocuments(), [])
  const notes = useLiveQuery(() => annotationCounts(), [])
  const jobs = useImports((s) => s.jobs)
  const importFiles = useImports((s) => s.importFiles)
  const [storage, setStorage] = useState<StorageStatus | null>(null)
  const picker = useRef<HTMLInputElement>(null)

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

  // Hasta que Dexie responde no se sabe si la biblioteca está vacía; pintar
  // el estado vacío y cambiarlo un frame después daría un salto feo.
  if (docs === undefined) return null

  const empty = docs.length === 0 && jobs.length === 0

  return (
    <main
      className={`mx-auto w-full max-w-[720px] px-6 ${
        empty
          ? 'flex min-h-[calc(100dvh-52px)] flex-col justify-center pb-24'
          : 'pt-14 pb-24 sm:pt-16'
      }`}
    >
      <DropZone dragging={dragging} onFiles={handleFiles} standalone={empty} />
      <ImportQueue jobs={jobs} />
      <StorageNotice status={storage} />

      {docs.length > 0 ? (
        <section className="mt-14">
          <h2 className="mb-[18px] eyebrow">Recientes</h2>
          <div className="grid grid-cols-2 gap-[22px] sm:grid-cols-3 lg:grid-cols-4">
            {docs.map((doc) => (
              <DocumentCard
                key={doc.id}
                doc={doc}
                notes={notes?.get(doc.id) ?? 0}
                onRemove={(id) => void softDeleteDocument(id)}
              />
            ))}

            <button
              type="button"
              onClick={() => picker.current?.click()}
              className="flex flex-col gap-2.5 text-left opacity-55 transition-opacity duration-150 ease-out hover:opacity-100"
            >
              <span className="grid h-[196px] place-items-center rounded-panel border-[1.5px] border-dashed border-outline text-ink-dim">
                <PlusIcon className="size-6" />
              </span>
              <span className="text-label text-ink-3">Añadir otro</span>
            </button>
          </div>
        </section>
      ) : null}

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
    </main>
  )
}
