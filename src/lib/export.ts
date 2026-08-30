import type {
  AnnotationRecord,
  CollectionItemRecord,
  CollectionRecord,
  DocumentRecord,
} from './db'
import { formatDate } from './format'

/** Versión del formato. Va dentro del archivo para que el importador pueda
 *  rechazar de plano lo que no reconozca en vez de adivinar. */
export const BACKUP_FORMAT = 'lecture-xi/1'

/** El registro del documento sin el blob: un export con los PDFs dentro sería
 *  1,37× la biblioteca entera en base64, construida en memoria. */
export type BackupDocument = Omit<DocumentRecord, 'blob'>

export interface Backup {
  format: typeof BACKUP_FORMAT
  exportedAt: number
  documents: BackupDocument[]
  annotations: AnnotationRecord[]
  /** Opcionales: una copia hecha antes de que existieran las colecciones no
   *  las trae, y tiene que seguir importándose sin quejarse. */
  collections?: CollectionRecord[]
  collectionItems?: CollectionItemRecord[]
}

export function buildBackup(
  documents: readonly DocumentRecord[],
  annotations: readonly AnnotationRecord[],
  now = Date.now(),
  collections: readonly CollectionRecord[] = [],
  collectionItems: readonly CollectionItemRecord[] = [],
): Backup {
  return {
    format: BACKUP_FORMAT,
    exportedAt: now,
    // `blob` fuera; el resto del registro entero, incluidos los campos de sync.
    documents: documents.map(({ blob: _blob, ...rest }) => rest),
    annotations: [...annotations],
    collections: [...collections],
    collectionItems: [...collectionItems],
  }
}

export const toJson = (backup: Backup): string => JSON.stringify(backup, null, 2)

/** Cada línea de la cita lleva su `>`: una cita de dos renglones no puede
 *  romper el bloque a la mitad. */
const quoteBlock = (text: string): string =>
  text
    .split('\n')
    .map((line) => `> ${line}`.trimEnd())
    .join('\n')

/** Markdown para pegar en las notas de uno. El color no viene: en Obsidian o
 *  en Notion, un «— amarillo» colgando de cada cita es ruido. Para recuperar
 *  el estado exacto está el JSON. */
export function toMarkdown(
  doc: Pick<DocumentRecord, 'title'>,
  annotations: readonly AnnotationRecord[],
  now = Date.now(),
): string {
  const count = annotations.length
  const out: string[] = [
    `# ${doc.title}`,
    '',
    `*Exportado el ${formatDate(now)} · ${count} ${count === 1 ? 'anotación' : 'anotaciones'}*`,
  ]

  let page = -1
  for (const note of annotations) {
    if (note.page !== page) {
      page = note.page
      out.push('', `## Página ${note.page}`)
    }
    out.push('', quoteBlock(note.quote ?? '*(resaltado por área)*'))
    if (note.note) out.push('', note.note)
  }

  out.push('')
  return out.join('\n')
}
