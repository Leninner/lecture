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

/** Traducción cacheada. **No** es un `BaseRecord** a propósito: es dato
 *  derivado, no dato del usuario. No entra en el export, no tiene nada que
 *  sincronizar y se puede borrar entera sin perder nada escrito. */
export interface TranslationRow {
  /** `${from}|${to}|${hash(text)}` */
  key: string
  /** El original. Se compara entero: así una colisión de hash es inofensiva. */
  text: string
  result: string
  at: number
}

export const db = new Dexie('lecture-xi') as Dexie & {
  documents: EntityTable<DocumentRecord, 'id'>
  annotations: EntityTable<AnnotationRecord, 'id'>
  translations: EntityTable<TranslationRow, 'key'>
}

// `deleted` no se indexa a propósito: IndexedDB no admite booleanos como clave.
// Se filtra en memoria, que a esta escala (decenas de docs, cientos de notas
// por doc) es irrelevante.
db.version(1).stores({
  documents: 'id, updatedAt, openedAt, title',
  annotations: 'id, docId, updatedAt, [docId+page]',
})

// `at` se indexa porque la poda ordena por él para quedarse con las recientes.
db.version(2).stores({
  translations: 'key, at',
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

/** Nº de anotaciones vivas por documento, en una sola pasada. */
export async function annotationCounts(): Promise<Map<string, number>> {
  const counts = new Map<string, number>()
  await db.annotations.each((n) => {
    if (!n.deleted) counts.set(n.docId, (counts.get(n.docId) ?? 0) + 1)
  })
  return counts
}

export type NewAnnotation = Omit<AnnotationRecord, keyof BaseRecord>

export async function createAnnotation(data: NewAnnotation): Promise<AnnotationRecord> {
  const record: AnnotationRecord = { ...baseRecord(), ...data }
  await db.annotations.add(record)
  return record
}

/** Anotaciones vivas de un documento, en orden de lectura: por página y, dentro
 *  de cada una, por dónde empieza la cita. Las de área no tienen offset y se
 *  ordenan por dónde caen en la hoja. */
export async function listAnnotations(docId: string): Promise<AnnotationRecord[]> {
  const all = await db.annotations.where('docId').equals(docId).toArray()
  return all
    .filter((n) => !n.deleted)
    .sort((a, b) => {
      if (a.page !== b.page) return a.page - b.page
      const byOffset = (a.startOffset ?? Infinity) - (b.startOffset ?? Infinity)
      if (byOffset !== 0 && Number.isFinite(byOffset)) return byOffset
      const top = (a.rects[0]?.y ?? 0) - (b.rects[0]?.y ?? 0)
      return top !== 0 ? top : a.createdAt - b.createdAt
    })
}

export async function updateAnnotation(
  id: string,
  patch: Partial<AnnotationRecord>,
): Promise<void> {
  await db.transaction('rw', db.annotations, async () => {
    const current = await db.annotations.get(id)
    if (!current) return
    await db.annotations.put(touch(current, patch))
  })
}

export async function softDeleteAnnotation(id: string): Promise<void> {
  await updateAnnotation(id, { deleted: true })
}

/** Única escritura que **no** pasa por `touch()`: perder el anclaje no es una
 *  edición del usuario, y sellar `updatedAt` haría que el panel dijera «hace un
 *  momento» cada vez que se abre un documento que cambió por debajo. */
export async function markOrphaned(id: string, orphaned: boolean): Promise<void> {
  await db.transaction('rw', db.annotations, async () => {
    const current = await db.annotations.get(id)
    if (!current || current.deleted || current.orphaned === orphaned) return
    await db.annotations.put({ ...current, orphaned })
  })
}

/** Borra todo de verdad, no con baja lógica: quien pulsa «Borrar datos» quiere
 *  recuperar el espacio, y un registro dado de baja lo sigue ocupando. La caché
 *  de traducciones también se va: ocupa sitio igual y no hay nada escrito por
 *  el usuario que perder. */
export async function wipeEverything(): Promise<void> {
  await db.transaction('rw', db.documents, db.annotations, db.translations, async () => {
    await db.documents.clear()
    await db.annotations.clear()
    await db.translations.clear()
  })
}

/** Todas las anotaciones vivas de la biblioteca, para exportarlas de una vez. */
export async function listAllAnnotations(): Promise<AnnotationRecord[]> {
  const all = await db.annotations.toArray()
  return all
    .filter((n) => !n.deleted)
    .sort((a, b) => a.docId.localeCompare(b.docId) || a.page - b.page)
}
