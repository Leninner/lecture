import {
  type AnnotationRecord,
  type CollectionItemRecord,
  type CollectionRecord,
  db,
  listDocuments,
} from './db'
import { type Backup, BACKUP_FORMAT, type BackupDocument } from './export'
import { HIGHLIGHTS } from './highlights'

export interface ImportSummary {
  added: number
  updated: number
  /** Ya estaban y lo del archivo no era más reciente. */
  unchanged: number
  /** Su documento no está en esta biblioteca. */
  orphaned: number
  /** Títulos de esos documentos, para poder decirlo por su nombre. */
  orphanTitles: string[]
  /** Registros del archivo que no tenían la forma esperada. */
  invalid: number
}

export type ParseResult = { ok: true; backup: Backup } | { ok: false; message: string }

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

const COLORS = new Set<string>(HIGHLIGHTS.map((h) => h.id))

const isRect = (v: unknown): boolean =>
  isObject(v) &&
  typeof v.x === 'number' &&
  typeof v.y === 'number' &&
  typeof v.w === 'number' &&
  typeof v.h === 'number'

/** Se valida campo a campo en vez de confiar en el JSON: el archivo lo puede
 *  haber tocado cualquiera, y una anotación a medias reventaría mucho después,
 *  al intentar pintarla en la página. */
function isAnnotation(v: unknown): v is AnnotationRecord {
  return (
    isObject(v) &&
    typeof v.id === 'string' &&
    typeof v.docId === 'string' &&
    typeof v.page === 'number' &&
    typeof v.color === 'string' &&
    COLORS.has(v.color) &&
    Array.isArray(v.rects) &&
    v.rects.every(isRect) &&
    typeof v.createdAt === 'number' &&
    typeof v.updatedAt === 'number'
  )
}

const isCollection = (v: unknown): v is CollectionRecord =>
  isObject(v) &&
  typeof v.id === 'string' &&
  typeof v.name === 'string' &&
  typeof v.color === 'string' &&
  COLORS.has(v.color) &&
  typeof v.updatedAt === 'number'

const isCollectionItem = (v: unknown): v is CollectionItemRecord =>
  isObject(v) &&
  typeof v.id === 'string' &&
  typeof v.collectionId === 'string' &&
  typeof v.docId === 'string' &&
  typeof v.updatedAt === 'number'

const isDocument = (v: unknown): v is BackupDocument =>
  isObject(v) &&
  typeof v.id === 'string' &&
  typeof v.title === 'string' &&
  typeof v.fileName === 'string' &&
  typeof v.byteSize === 'number'

export function parseBackup(text: string): ParseResult {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return { ok: false, message: 'El archivo no es JSON válido.' }
  }
  if (!isObject(raw) || raw.format !== BACKUP_FORMAT) {
    return { ok: false, message: 'Ese JSON no es una copia de Lecture XI.' }
  }
  if (!Array.isArray(raw.documents) || !Array.isArray(raw.annotations)) {
    return { ok: false, message: 'La copia está incompleta: faltan documentos o anotaciones.' }
  }
  return {
    ok: true,
    backup: {
      format: BACKUP_FORMAT,
      exportedAt: typeof raw.exportedAt === 'number' ? raw.exportedAt : Date.now(),
      documents: raw.documents.filter(isDocument),
      annotations: raw.annotations.filter(isAnnotation),
      collections: Array.isArray(raw.collections) ? raw.collections.filter(isCollection) : [],
      collectionItems: Array.isArray(raw.collectionItems)
        ? raw.collectionItems.filter(isCollectionItem)
        : [],
    },
  }
}

/** Cuántos registros del archivo se cayeron al validarlos. */
export function countInvalid(text: string, backup: Backup): number {
  try {
    const raw = JSON.parse(text) as { documents?: unknown[]; annotations?: unknown[] }
    const documents = (raw.documents?.length ?? 0) - backup.documents.length
    const annotations = (raw.annotations?.length ?? 0) - backup.annotations.length
    return Math.max(0, documents) + Math.max(0, annotations)
  } catch {
    return 0
  }
}

/** Huella de un documento sin su contenido. El nombre y el tamaño exacto
 *  bastan para reconocer el mismo PDF importado en otro dispositivo. */
const fingerprint = (doc: { fileName: string; byteSize: number }): string =>
  `${doc.fileName} ${doc.byteSize}`

/** Funde una copia en la biblioteca actual. Las anotaciones se emparejan por
 *  `id` y gana la escritura más reciente: es exactamente para lo que el modelo
 *  lleva `updatedAt` y `deviceId` desde la fase 1. */
export async function applyBackup(backup: Backup): Promise<ImportSummary> {
  const locals = await listDocuments()
  const byId = new Map(locals.map((d) => [d.id, d]))
  const byFile = new Map(locals.map((d) => [fingerprint(d), d]))

  // docId del archivo → docId de aquí. Primero por id; si el PDF se importó
  // aparte en este dispositivo tendrá otro id, y entonces se busca por nombre
  // y tamaño.
  const target = new Map<string, string>()
  const names = new Map<string, string>()
  for (const doc of backup.documents) {
    names.set(doc.id, doc.title)
    const local = byId.get(doc.id) ?? byFile.get(fingerprint(doc))
    if (local) target.set(doc.id, local.id)
  }

  const summary: ImportSummary = {
    added: 0,
    updated: 0,
    unchanged: 0,
    orphaned: 0,
    orphanTitles: [],
    invalid: 0,
  }
  const orphans = new Set<string>()

  await db.transaction('rw', db.annotations, async () => {
    for (const note of backup.annotations) {
      const docId = target.get(note.docId)
      if (!docId) {
        summary.orphaned++
        orphans.add(names.get(note.docId) ?? 'Documento desconocido')
        continue
      }
      const current = await db.annotations.get(note.id)
      if (!current) {
        await db.annotations.add({ ...note, docId })
        summary.added++
      } else if (note.updatedAt > current.updatedAt) {
        await db.annotations.put({ ...note, docId })
        summary.updated++
      } else {
        summary.unchanged++
      }
    }
  })

  // Las colecciones se funden aparte y no entran en el recuento: lo que la
  // frase cuenta son anotaciones, que es lo que uno teme perder. Las
  // pertenencias cuyo documento no está aquí se descartan sin ruido; si ese
  // PDF aparece luego, se vuelve a importar la copia y entran.
  await db.transaction('rw', db.collections, db.collectionItems, async () => {
    for (const collection of backup.collections ?? []) {
      const current = await db.collections.get(collection.id)
      if (!current || collection.updatedAt > current.updatedAt) {
        await db.collections.put(collection)
      }
    }
    const known = new Set((await db.collections.toArray()).map((c) => c.id))
    for (const item of backup.collectionItems ?? []) {
      if (!known.has(item.collectionId)) continue
      const docId = target.get(item.docId)
      if (!docId) continue
      const current = await db.collectionItems.get(item.id)
      if (!current || item.updatedAt > current.updatedAt) {
        await db.collectionItems.put({ ...item, docId })
      }
    }
  })

  summary.orphanTitles = [...orphans]
  return summary
}
