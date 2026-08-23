import { Dexie, type EntityTable } from 'dexie'
import type { HighlightId } from './highlights'
import { baseRecord, type BaseRecord, touch } from './records'

/** Rectángulo normalizado 0–1 sobre el viewport base (scale 1) de la página.
 *  Guardado así, un subrayado se repinta igual a cualquier zoom. */
export interface NormRect {
  x: number
  y: number
  w: number
  h: number
}

export interface DocumentRecord extends BaseRecord {
  title: string
  fileName: string
  byteSize: number
  pageCount: number
  blob: Blob
  coverThumb: string | null
  /** width / height de la página 1: deja reservar el hueco de la card sin saltos. */
  coverAspect: number | null
  lastPage: number
  /** 0–1 */
  progress: number
  openedAt: number | null
  author: string | null
  subject: string | null
  producer: string | null
  /** null cuando no se pudo determinar. false ⇒ PDF escaneado, va a modo área. */
  hasTextLayer: boolean | null
}

export interface AnnotationRecord extends BaseRecord {
  docId: string
  page: number
  color: HighlightId
  /** null en resaltados por área (PDF sin capa de texto). */
  quote: string | null
  prefix: string | null
  suffix: string | null
  startOffset: number | null
  endOffset: number | null
  rects: NormRect[]
  note: string | null
  /** true si al recargar no se pudo re-anclar por texto y solo quedan rects. */
  orphaned: boolean
}

export const db = new Dexie('marca') as Dexie & {
  documents: EntityTable<DocumentRecord, 'id'>
  annotations: EntityTable<AnnotationRecord, 'id'>
}

// `deleted` no se indexa a propósito: IndexedDB no admite booleanos como clave.
// Se filtra en memoria, que a esta escala (decenas de docs, cientos de notas
// por doc) es irrelevante.
db.version(1).stores({
  documents: 'id, updatedAt, openedAt, title',
  annotations: 'id, docId, updatedAt, [docId+page]',
})

export type NewDocument = Omit<DocumentRecord, keyof BaseRecord>

export async function createDocument(data: NewDocument): Promise<DocumentRecord> {
  const record: DocumentRecord = { ...baseRecord(), ...data }
  await db.documents.add(record)
  return record
}

/** Documentos vivos, del más reciente al más antiguo. */
export async function listDocuments(): Promise<DocumentRecord[]> {
  const all = await db.documents.toArray()
  return all
    .filter((d) => !d.deleted)
    .sort((a, b) => (b.openedAt ?? b.createdAt) - (a.openedAt ?? a.createdAt))
}

export async function updateDocument(
  id: string,
  patch: Partial<DocumentRecord>,
): Promise<void> {
  await db.transaction('rw', db.documents, async () => {
    const current = await db.documents.get(id)
    if (!current) return
    await db.documents.put(touch(current, patch))
  })
}

/** Baja lógica: se libera el blob (lo pesado) pero el registro sobrevive para
 *  que el borrado sea propagable el día que haya sync. */
export async function softDeleteDocument(id: string): Promise<void> {
  await db.transaction('rw', db.documents, db.annotations, async () => {
    const doc = await db.documents.get(id)
    if (!doc) return
    await db.documents.put(
      touch(doc, { deleted: true, blob: new Blob([], { type: 'application/pdf' }), coverThumb: null }),
    )
    const notes = await db.annotations.where('docId').equals(id).toArray()
    await db.annotations.bulkPut(notes.map((n) => touch(n, { deleted: true })))
  })
}

export async function countAnnotations(docId: string): Promise<number> {
  const notes = await db.annotations.where('docId').equals(docId).toArray()
  return notes.filter((n) => !n.deleted).length
}

/** Nº de anotaciones vivas por documento, en una sola pasada. */
export async function annotationCounts(): Promise<Map<string, number>> {
  const counts = new Map<string, number>()
  await db.annotations.each((n) => {
    if (!n.deleted) counts.set(n.docId, (counts.get(n.docId) ?? 0) + 1)
  })
  return counts
}
