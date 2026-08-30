import { Dexie, type EntityTable } from 'dexie'
import type { HighlightId } from './highlights'
import { baseRecord, type BaseRecord, isLive, touch } from './records'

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
  /** Opcional a propósito: los registros anteriores a las colecciones no lo
   *  llevan y `undefined` ya se lee como «no». */
  favorite?: boolean
}

/** Una agrupación. Plana: no anida, y un documento puede estar en varias.
 *  Con carpetas habría que elegir un único sitio, y elegir mal es lo que hace
 *  que nadie vuelva a ordenar nada. */
export interface CollectionRecord extends BaseRecord {
  name: string
  /** Uno de los cinco colores del subrayado; no se inventan colores nuevos. */
  color: HighlightId
  /** Posición en la barra lateral. Se reordena arrastrando. */
  order: number
}

/** Pertenencia, en su propia tabla y no como array dentro de la colección:
 *  así añadir y quitar son altas y bajas de registros independientes y el día
 *  que haya sync se fusionan sin que dos dispositivos se pisen la lista. */
export interface CollectionItemRecord extends BaseRecord {
  collectionId: string
  docId: string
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
  collections: EntityTable<CollectionRecord, 'id'>
  collectionItems: EntityTable<CollectionItemRecord, 'id'>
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

// El índice compuesto es el que evita duplicar una pertenencia: antes de dar
// de alta se busca por [collectionId+docId] y, si ya existe muerta, revive.
db.version(3).stores({
  collections: 'id, updatedAt, order',
  collectionItems: 'id, collectionId, docId, [collectionId+docId]',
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
  await db.transaction('rw', db.documents, db.annotations, db.collectionItems, async () => {
    const doc = await db.documents.get(id)
    if (!doc) return
    await db.documents.put(
      touch(doc, { deleted: true, blob: new Blob([], { type: 'application/pdf' }), coverThumb: null }),
    )
    const notes = await db.annotations.where('docId').equals(id).toArray()
    await db.annotations.bulkPut(notes.map((n) => touch(n, { deleted: true })))
    const members = await db.collectionItems.where('docId').equals(id).toArray()
    await db.collectionItems.bulkPut(members.map((m) => touch(m, { deleted: true })))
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
  await db.transaction(
    'rw',
    db.documents,
    db.annotations,
    db.translations,
    db.collections,
    db.collectionItems,
    async () => {
      await db.documents.clear()
      await db.annotations.clear()
      await db.translations.clear()
      await db.collections.clear()
      await db.collectionItems.clear()
    },
  )
}

/** Todas las anotaciones vivas de la biblioteca, para exportarlas de una vez. */
export async function listAllAnnotations(): Promise<AnnotationRecord[]> {
  const all = await db.annotations.toArray()
  return all
    .filter((n) => !n.deleted)
    .sort((a, b) => a.docId.localeCompare(b.docId) || a.page - b.page)
}

/** Marca o desmarca un favorito. Es un campo del documento y no una colección
 *  reservada: así no aparece en la lista de colecciones ni se puede borrar. */
export async function toggleFavorite(id: string): Promise<void> {
  await db.transaction('rw', db.documents, async () => {
    const doc = await db.documents.get(id)
    if (!doc) return
    await db.documents.put(touch(doc, { favorite: !doc.favorite }))
  })
}

/* ───────────────────────── Colecciones ───────────────────────── */

/** Colecciones vivas, en el orden en que se ven en la barra lateral. */
export async function listCollections(): Promise<CollectionRecord[]> {
  const all = await db.collections.toArray()
  return all.filter(isLive).sort((a, b) => a.order - b.order || a.createdAt - b.createdAt)
}

export async function createCollection(name: string, color: HighlightId): Promise<CollectionRecord> {
  const live = await listCollections()
  const record: CollectionRecord = {
    ...baseRecord(),
    name: name.trim() || 'Sin título',
    color,
    order: live.length,
  }
  await db.collections.add(record)
  return record
}

export async function updateCollection(
  id: string,
  patch: Partial<Pick<CollectionRecord, 'name' | 'color' | 'order'>>,
): Promise<void> {
  await db.transaction('rw', db.collections, async () => {
    const current = await db.collections.get(id)
    if (!current) return
    await db.collections.put(touch<CollectionRecord>(current, patch))
  })
}

/** Borrar la colección no toca los documentos: solo deshace la agrupación. */
export async function softDeleteCollection(id: string): Promise<void> {
  await db.transaction('rw', db.collections, db.collectionItems, async () => {
    const current = await db.collections.get(id)
    if (!current) return
    await db.collections.put(touch(current, { deleted: true }))
    const members = await db.collectionItems.where('collectionId').equals(id).toArray()
    await db.collectionItems.bulkPut(members.map((m) => touch(m, { deleted: true })))
  })
}

/** Pertenencias vivas: para cada documento, los ids de sus colecciones. */
export async function membershipsByDoc(): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>()
  await db.collectionItems.each((item) => {
    if (item.deleted) return
    const list = map.get(item.docId)
    if (list) list.push(item.collectionId)
    else map.set(item.docId, [item.collectionId])
  })
  return map
}

/** Mete o saca varios documentos de una colección de una sola vez. Revivir un
 *  registro dado de baja, en lugar de crear otro, mantiene una única fila por
 *  par (colección, documento) por muchas veces que se entre y se salga. */
export async function setMembership(
  docIds: readonly string[],
  collectionId: string,
  member: boolean,
): Promise<void> {
  await db.transaction('rw', db.collectionItems, async () => {
    for (const docId of docIds) {
      const existing = await db.collectionItems
        .where('[collectionId+docId]')
        .equals([collectionId, docId])
        .first()

      if (existing) {
        if (existing.deleted === !member) continue
        await db.collectionItems.put(touch(existing, { deleted: !member }))
      } else if (member) {
        await db.collectionItems.add({ ...baseRecord(), collectionId, docId })
      }
    }
  })
}
