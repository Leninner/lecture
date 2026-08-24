import type { AnnotationRecord, DocumentRecord } from '../../src/lib/db'

let seq = 0

/** Una anotación completa y válida, para poder romperla campo a campo en cada
 *  prueba sin repetir el registro entero. */
export function note(patch: Partial<AnnotationRecord> = {}): AnnotationRecord {
  seq++
  return {
    id: `note-${seq}`,
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
    deviceId: 'dev-test',
    deleted: false,
    docId: 'doc-1',
    page: 1,
    color: 'yellow',
    quote: 'Una cita cualquiera.',
    prefix: null,
    suffix: null,
    startOffset: 0,
    endOffset: 20,
    rects: [{ x: 0.1, y: 0.2, w: 0.3, h: 0.02 }],
    note: null,
    orphaned: false,
    ...patch,
  }
}

/** Un documento completo, con su blob: el que se guarda de verdad en Dexie. */
export function document(patch: Partial<DocumentRecord> = {}): DocumentRecord {
  seq++
  return {
    id: `doc-${seq}`,
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
    deviceId: 'dev-test',
    deleted: false,
    title: 'Documento de prueba',
    fileName: 'prueba.pdf',
    byteSize: 1024,
    pageCount: 4,
    blob: new Blob(['%PDF-1.4'], { type: 'application/pdf' }),
    coverThumb: null,
    coverAspect: 0.77,
    lastPage: 1,
    progress: 0,
    openedAt: null,
    author: null,
    subject: null,
    producer: null,
    hasTextLayer: true,
    ...patch,
  }
}
