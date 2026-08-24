import { beforeEach, describe, expect, test } from 'vitest'
import { db } from '../../src/lib/db'
import { type Backup, BACKUP_FORMAT, toJson } from '../../src/lib/export'
import { applyBackup, countInvalid, parseBackup } from '../../src/lib/import'
import { document, note } from './records'

const backup = (patch: Partial<Backup> = {}): Backup => ({
  format: BACKUP_FORMAT,
  exportedAt: 1_700_000_000_000,
  documents: [],
  annotations: [],
  ...patch,
})

/** Lo que se lee de un archivo: el objeto pasado a JSON y vuelto a leer, con la
 *  libertad de meter campos que el tipo no admite. */
const file = (raw: unknown): string => JSON.stringify(raw)

describe('parseBackup', () => {
  test('rechaza lo que no es JSON', () => {
    const result = parseBackup('esto no es un json {{{')
    expect(result).toEqual({ ok: false, message: 'El archivo no es JSON válido.' })
  })

  test('rechaza un JSON que no es una copia de Lecture XI', () => {
    expect(parseBackup(file({ hola: 'mundo' }))).toMatchObject({ ok: false })
    expect(parseBackup(file({ format: 'otra-app/3', documents: [], annotations: [] }))).toEqual({
      ok: false,
      message: 'Ese JSON no es una copia de Lecture XI.',
    })
  })

  test('rechaza una copia sin las listas', () => {
    expect(parseBackup(file({ format: BACKUP_FORMAT, documents: [] }))).toEqual({
      ok: false,
      message: 'La copia está incompleta: faltan documentos o anotaciones.',
    })
  })

  test('tira las anotaciones a medias y se queda con las buenas', () => {
    const good = note()
    const raw = {
      format: BACKUP_FORMAT,
      exportedAt: 1,
      documents: [],
      annotations: [
        good,
        { ...note(), rects: undefined }, // sin rects no hay nada que pintar
        { ...note(), page: '3' }, // página que no es número
        { ...note(), docId: undefined },
        { ...note(), updatedAt: undefined }, // sin sello no se puede fundir
        null,
        'una cadena suelta',
      ],
    }

    const result = parseBackup(file(raw))
    expect(result.ok).toBe(true)
    expect(result.ok && result.backup.annotations).toHaveLength(1)
    expect(result.ok && result.backup.annotations[0]!.id).toBe(good.id)
    expect(countInvalid(file(raw), result.ok ? result.backup : backup())).toBe(6)
  })

  test('un color inventado no entra: el panel lo pintaría de nada', () => {
    const raw = {
      format: BACKUP_FORMAT,
      documents: [],
      annotations: [{ ...note(), color: 'turquesa' }, { ...note(), color: 'purple' }],
    }
    const result = parseBackup(file(raw))
    expect(result.ok && result.backup.annotations.map((n) => n.color)).toEqual(['purple'])
  })

  test('tira los documentos a medias', () => {
    const raw = {
      format: BACKUP_FORMAT,
      documents: [
        { id: 'a', title: 'Uno', fileName: 'uno.pdf', byteSize: 10 },
        { id: 'b', title: 'Dos', fileName: 'dos.pdf' }, // sin tamaño no hay huella
        { title: 'Tres', fileName: 'tres.pdf', byteSize: 10 },
      ],
      annotations: [],
    }
    const result = parseBackup(file(raw))
    expect(result.ok && result.backup.documents.map((d) => d.id)).toEqual(['a'])
    expect(countInvalid(file(raw), result.ok ? result.backup : backup())).toBe(2)
  })

  test('sin `exportedAt` se sella al abrirlo, no se deja en blanco', () => {
    const before = Date.now()
    const result = parseBackup(file({ format: BACKUP_FORMAT, documents: [], annotations: [] }))
    expect(result.ok && result.backup.exportedAt).toBeGreaterThanOrEqual(before)
  })

  test('lo que exporta la app se vuelve a leer entero', () => {
    const round = parseBackup(
      toJson(backup({ documents: [], annotations: [note(), note({ color: 'blue' })] })),
    )
    expect(round.ok && round.backup.annotations).toHaveLength(2)
  })
})

describe('applyBackup', () => {
  beforeEach(async () => {
    await db.documents.clear()
    await db.annotations.clear()
  })

  test('las anotaciones de un documento que está aquí se añaden', async () => {
    const doc = document({ id: 'doc-local' })
    await db.documents.add(doc)

    const summary = await applyBackup(
      backup({
        documents: [{ ...doc, blob: undefined } as never],
        annotations: [note({ docId: 'doc-local' }), note({ docId: 'doc-local', page: 2 })],
      }),
    )

    expect(summary).toMatchObject({ added: 2, updated: 0, unchanged: 0, orphaned: 0 })
    expect(await db.annotations.count()).toBe(2)
  })

  test('el mismo PDF importado con otro id se reconoce por nombre y tamaño', async () => {
    const local = document({ id: 'aqui', fileName: 'libro.pdf', byteSize: 4096 })
    await db.documents.add(local)

    const summary = await applyBackup(
      backup({
        documents: [
          { ...document({ id: 'alla', fileName: 'libro.pdf', byteSize: 4096 }), blob: undefined },
        ] as never,
        annotations: [note({ docId: 'alla' })],
      }),
    )

    expect(summary.added).toBe(1)
    // La anotación queda colgando del documento de aquí, no del id del archivo.
    expect((await db.annotations.toArray())[0]!.docId).toBe('aqui')
  })

  test('gana la escritura más reciente y el local no se pisa con lo viejo', async () => {
    const doc = document({ id: 'doc-local' })
    await db.documents.add(doc)

    // Dos anotaciones que existen a los dos lados: en una manda lo de aquí y en
    // la otra lo del archivo, y lo único que lo decide es `updatedAt`.
    const reciente = note({ id: 'reciente', docId: 'doc-local', note: 'aquí', updatedAt: 2_000 })
    const vieja = note({ id: 'vieja', docId: 'doc-local', note: 'aquí', updatedAt: 1_000 })
    await db.annotations.bulkAdd([reciente, vieja])

    const summary = await applyBackup(
      backup({
        documents: [{ ...doc, blob: undefined }] as never,
        annotations: [
          { ...reciente, note: 'allá', updatedAt: 1_500 },
          { ...vieja, note: 'allá', updatedAt: 5_000 },
        ],
      }),
    )

    expect(summary).toMatchObject({ added: 0, updated: 1, unchanged: 1 })
    expect((await db.annotations.get('reciente'))!.note).toBe('aquí')
    expect((await db.annotations.get('vieja'))!.note).toBe('allá')
  })

  test('las anotaciones sin documento se cuentan y se dicen por su nombre', async () => {
    const summary = await applyBackup(
      backup({
        documents: [
          { ...document({ id: 'fantasma', title: 'Un libro que no tengo' }), blob: undefined },
        ] as never,
        annotations: [note({ docId: 'fantasma' }), note({ docId: 'fantasma' })],
      }),
    )

    expect(summary.orphaned).toBe(2)
    expect(summary.orphanTitles).toEqual(['Un libro que no tengo'])
    expect(await db.annotations.count()).toBe(0)
  })

  test('un documento dado de baja no adopta anotaciones de vuelta', async () => {
    const doc = document({ id: 'doc-local', deleted: true })
    await db.documents.add(doc)

    const summary = await applyBackup(
      backup({
        documents: [{ ...doc, blob: undefined }] as never,
        annotations: [note({ docId: 'doc-local' })],
      }),
    )
    expect(summary.orphaned).toBe(1)
  })
})
