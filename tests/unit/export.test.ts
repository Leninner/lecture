import { describe, expect, test } from 'vitest'
import type { AnnotationRecord } from '../../src/lib/db'
import { BACKUP_FORMAT, buildBackup, toJson, toMarkdown } from '../../src/lib/export'
import { note } from './records'

const doc = { title: 'El nombre del viento' }
// 4 de marzo de 2026, para que la cabecera no dependa del día que se ejecute.
const NOW = Date.UTC(2026, 2, 4, 12)

describe('toMarkdown', () => {
  test('cada renglón de una cita de varias líneas lleva su «>»', () => {
    const quote = 'Primero fue el silencio.\nDespués, la música.\nY al final, nada.'
    const md = toMarkdown(doc, [note({ page: 3, quote })], NOW)

    expect(md).toContain('> Primero fue el silencio.\n> Después, la música.\n> Y al final, nada.')
    // Sin repetir el `>` como bloque partido: es una sola cita.
    expect(md.split('\n').filter((line) => line.startsWith('>'))).toHaveLength(3)
  })

  test('un renglón vacío dentro de la cita no deja un «> » colgando', () => {
    const md = toMarkdown(doc, [note({ quote: 'Uno\n\nDos' })], NOW)
    expect(md).toContain('> Uno\n>\n> Dos')
  })

  test('una anotación de área lo dice en vez de citar nada', () => {
    const md = toMarkdown(doc, [note({ page: 2, quote: null })], NOW)
    expect(md).toContain('> *(resaltado por área)*')
  })

  test('la nota va debajo de su cita, separada por una línea en blanco', () => {
    const md = toMarkdown(doc, [note({ quote: 'Una cita.', note: 'Lo que pensé al leerla.' })], NOW)
    expect(md).toContain('> Una cita.\n\nLo que pensé al leerla.')
  })

  test('agrupa por página y no repite la cabecera', () => {
    const md = toMarkdown(
      doc,
      [
        note({ page: 1, quote: 'Uno' }),
        note({ page: 1, quote: 'Dos' }),
        note({ page: 7, quote: 'Tres' }),
      ],
      NOW,
    )
    expect(md.match(/^## Página 1$/gm)).toHaveLength(1)
    expect(md.match(/^## Página 7$/gm)).toHaveLength(1)
    expect(md).toContain('# El nombre del viento')
    expect(md).toContain('3 anotaciones')
  })

  test('una sola anotación se cuenta en singular', () => {
    expect(toMarkdown(doc, [note({ quote: 'Sola' })], NOW)).toContain('1 anotación')
  })

  test('un documento sin anotaciones sigue saliendo entero', () => {
    const md = toMarkdown(doc, [], NOW)
    expect(md).toContain('# El nombre del viento')
    expect(md).toContain('0 anotaciones')
    expect(md).not.toContain('##')
  })

  test('termina en un salto de línea', () => {
    expect(toMarkdown(doc, [note({ quote: 'Algo' })], NOW).endsWith('\n')).toBe(true)
  })
})

describe('buildBackup', () => {
  test('el blob del PDF no viaja, el resto del registro sí', () => {
    const blob = new Blob(['%PDF-1.4'], { type: 'application/pdf' })
    const record = {
      id: 'doc-1',
      createdAt: 1,
      updatedAt: 2,
      deviceId: 'dev-1',
      deleted: false,
      title: 'Uno',
      fileName: 'uno.pdf',
      byteSize: 8,
      pageCount: 4,
      blob,
      coverThumb: 'data:image/webp;base64,AA',
      coverAspect: 0.77,
      lastPage: 2,
      progress: 0.5,
      openedAt: 3,
      author: null,
      subject: null,
      producer: null,
      hasTextLayer: true,
    }

    const backup = buildBackup([record], [note({ docId: 'doc-1' })], NOW)
    expect(backup.format).toBe(BACKUP_FORMAT)
    expect(backup.exportedAt).toBe(NOW)
    expect(backup.documents[0]).not.toHaveProperty('blob')
    // Los campos de sync son justo lo que hace falta al reimportar.
    expect(backup.documents[0]).toMatchObject({
      id: 'doc-1',
      deviceId: 'dev-1',
      updatedAt: 2,
      deleted: false,
      lastPage: 2,
    })
    expect(JSON.parse(toJson(backup)).annotations).toHaveLength(1)
  })

  test('el JSON sale con sangría: se abre en un editor y se lee', () => {
    expect(toJson(buildBackup([], [] as AnnotationRecord[], NOW))).toContain('\n  "format"')
  })
})
