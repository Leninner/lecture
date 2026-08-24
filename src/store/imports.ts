import { create } from 'zustand'
import { createDocument } from '../lib/db'
import { pickTitle } from '../lib/format'
import { uuid } from '../lib/ids'
import { requestPersistence } from '../lib/storage'

/** pdf.js son ~400 kB. Cargarlo solo al importar el primer archivo deja que
 *  el shell de la app abra al instante, que es lo que se espera de una PWA. */
const pdfModule = () => import('../lib/pdf')

export type ImportPhase =
  | { kind: 'reading' }
  | { kind: 'opening' }
  | { kind: 'rendering' }
  | { kind: 'password'; retry: boolean }
  | { kind: 'failed'; message: string }

export interface ImportJob {
  id: string
  fileName: string
  byteSize: number
  phase: ImportPhase
}

/** Los bytes viven fuera del store: meter varios MB en el estado de React
 *  haría que cada render arrastre el archivo entero. */
const buffers = new Map<string, Uint8Array>()

interface ImportStore {
  jobs: ImportJob[]
  importFiles: (files: readonly File[]) => Promise<void>
  unlock: (id: string, password: string) => Promise<void>
  dismiss: (id: string) => void
}

const isPdf = (file: File): boolean =>
  file.type === 'application/pdf' || /\.pdf$/i.test(file.name)

export const useImports = create<ImportStore>()((set, get) => {
  const patch = (id: string, phase: ImportPhase) =>
    set((s) => ({ jobs: s.jobs.map((j) => (j.id === id ? { ...j, phase } : j)) }))

  const finish = (id: string) => {
    buffers.delete(id)
    set((s) => ({ jobs: s.jobs.filter((j) => j.id !== id) }))
  }

  async function process(id: string, password?: string): Promise<void> {
    const bytes = buffers.get(id)
    const job = get().jobs.find((j) => j.id === id)
    if (!bytes || !job) return

    patch(id, { kind: 'opening' })
    const pdf = await pdfModule()
    const result = await pdf.loadPdf(bytes, password)

    if (!result.ok) {
      const { error } = result
      if (error.kind === 'password-required') return patch(id, { kind: 'password', retry: false })
      if (error.kind === 'password-wrong') return patch(id, { kind: 'password', retry: true })
      return patch(id, { kind: 'failed', message: pdf.describeError(error) })
    }

    const { doc } = result
    try {
      patch(id, { kind: 'rendering' })
      const summary = await pdf.readSummary(doc)
      const [cover, hasTextLayer] = await Promise.all([
        pdf.renderCover(doc),
        pdf.probeTextLayer(doc),
      ])

      await createDocument({
        title: pickTitle(summary.title, job.fileName),
        fileName: job.fileName,
        byteSize: job.byteSize,
        pageCount: summary.pageCount,
        blob: new Blob([bytes as BlobPart], { type: 'application/pdf' }),
        coverThumb: cover?.dataUrl ?? null,
        coverAspect: cover?.aspect ?? null,
        lastPage: 1,
        progress: 0,
        openedAt: null,
        author: summary.author,
        subject: summary.subject,
        producer: summary.producer,
        hasTextLayer,
      })
      finish(id)
    } catch (err) {
      patch(id, {
        kind: 'failed',
        message:
          err instanceof Error && err.name === 'QuotaExceededError'
            ? 'No queda espacio en este dispositivo.'
            : 'No se pudo guardar el documento.',
      })
    } finally {
      void doc.loadingTask.destroy()
    }
  }

  return {
    jobs: [],

    importFiles: async (files) => {
      if (files.length === 0) return
      // El permiso de almacenamiento persistente se pide aquí, con el primer
      // archivo real, no al abrir la app.
      void requestPersistence()

      const queued = files.map((file) => ({
        file,
        job: {
          id: uuid(),
          fileName: file.name,
          byteSize: file.size,
          phase: { kind: 'reading' } as ImportPhase,
        } satisfies ImportJob,
      }))
      set((s) => ({ jobs: [...s.jobs, ...queued.map((q) => q.job)] }))

      // En serie: dos PDFs grandes decodificando a la vez pelean por el worker
      // y el hilo principal se nota.
      for (const { file, job } of queued) {
        if (!isPdf(file)) {
          if (/\.json$/i.test(file.name)) {
            patch(job.id, {
              kind: 'failed',
              message: 'Eso parece una copia de Lecture XI: se importa desde Ajustes.',
            })
            continue
          }
          patch(job.id, { kind: 'failed', message: 'No es un PDF.' })
          continue
        }
        try {
          buffers.set(job.id, new Uint8Array(await file.arrayBuffer()))
        } catch {
          patch(job.id, { kind: 'failed', message: 'No se pudo leer el archivo.' })
          continue
        }
        await process(job.id)
      }
    },

    unlock: (id, password) => process(id, password),

    dismiss: (id) => finish(id),
  }
})
