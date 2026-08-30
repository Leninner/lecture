import {
  db,
  listAllAnnotations,
  listAnnotations,
  listCollections,
  listDocuments,
} from './db'
import { safeFileName, saveText } from './download'
import { buildBackup, toJson, toMarkdown } from './export'
import { formatDate } from './format'

export type ExportFormat = 'markdown' | 'json'

/** Exporta un documento y sus anotaciones. El Markdown es para pegar en las
 *  notas de uno; el JSON, para recuperar el estado exacto. */
export async function exportDocument(docId: string, format: ExportFormat): Promise<boolean> {
  const doc = await db.documents.get(docId)
  if (!doc || doc.deleted) return false
  const notes = await listAnnotations(docId)

  if (format === 'markdown') {
    saveText(safeFileName(doc.title, 'md'), toMarkdown(doc, notes), 'text/markdown')
  } else {
    saveText(safeFileName(doc.title, 'json'), toJson(buildBackup([doc], notes)), 'application/json')
  }
  return true
}

/** Toda la biblioteca en un solo JSON. */
export async function exportLibrary(): Promise<void> {
  const [documents, annotations, collections, items] = await Promise.all([
    listDocuments(),
    listAllAnnotations(),
    listCollections(),
    db.collectionItems.filter((i) => !i.deleted).toArray(),
  ])
  const backup = buildBackup(documents, annotations, Date.now(), collections, items)
  saveText(
    safeFileName(`Lecture XI ${formatDate(backup.exportedAt)}`, 'json'),
    toJson(backup),
    'application/json',
  )
}
