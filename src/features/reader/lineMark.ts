import { useAnnotations } from '../../store/annotations'
import { type LineBox, linesOf, pageAt, pointAt } from './caret'
import { rowIndexAt, rowsOf } from './readingLines'
import { readRange } from './selection'

/** Hueco horizontal a partir del cual dos trozos del mismo renglón son
 *  columnas distintas, en alturas de renglón. */
const GUTTER = 2.5

/** Los trozos de texto del renglón visual bajo `y`, recortados a la columna
 *  más cercana a `x`. En un PDF a dos columnas, el renglón agrupado por altura
 *  junta las dos; resaltar ambas sería marcar media frase de otro párrafo. */
function columnRow(lines: readonly LineBox[], row: { y: number; h: number }, x: number): LineBox[] {
  const inRow = lines
    .filter((l) => {
      const center = l.y + l.h / 2
      return center >= row.y && center <= row.y + row.h
    })
    .sort((a, b) => a.x - b.x)
  if (inRow.length === 0) return []

  const clusters: LineBox[][] = [[inRow[0]!]]
  for (const line of inRow.slice(1)) {
    const current = clusters[clusters.length - 1]!
    const prev = current[current.length - 1]!
    if (line.x - (prev.x + prev.w) > Math.max(24, row.h * GUTTER)) clusters.push([line])
    else current.push(line)
  }

  const gapTo = (cluster: LineBox[]) => {
    const from = cluster[0]!.x
    const last = cluster[cluster.length - 1]!
    const to = last.x + last.w
    return x < from ? from - x : x > to ? x - to : 0
  }
  return clusters.reduce((best, c) => (gapTo(c) < gapTo(best) ? c : best))
}

/** El rango del DOM que cubre el renglón bajo un punto de pantalla. */
export function rowRangeAt(x: number, y: number): Range | null {
  const handle = pageAt(x, y)
  if (!handle) return null
  const box = handle.element.getBoundingClientRect()
  const rows = rowsOf(handle)
  const at = rowIndexAt(rows, y - box.top)
  const row = rows[at]
  if (!row) return null

  const pieces = columnRow(linesOf(handle), row, x - box.left)
  if (pieces.length === 0) return null

  // De izquierda a derecha no tiene por qué ser el orden del documento; el
  // rango se ordena para no quedar del revés.
  const first = pieces[0]!.div
  const last = pieces[pieces.length - 1]!.div
  const a = pointAt(first, 0)
  const b = pointAt(last, (last.textContent ?? '').length)
  const range = document.createRange()
  range.setStart(a.node, a.offset)
  range.setEnd(b.node, b.offset)
  if (range.collapsed) {
    range.setStart(pointAt(last, 0).node, pointAt(last, 0).offset)
    const end = pointAt(first, (first.textContent ?? '').length)
    range.setEnd(end.node, end.offset)
  }
  return range
}

/** Resalta con el último color usado. Si ya hay algo seleccionado manda eso;
 *  si no, el renglón bajo el punto. Devuelve lo que hizo, para contarlo. */
export async function markAt(x: number, y: number): Promise<'selection' | 'line' | null> {
  const notes = useAnnotations.getState()
  if (notes.draft && notes.draft.kind !== 'edit') {
    await notes.apply(notes.color)
    return 'selection'
  }
  const range = rowRangeAt(x, y)
  if (!range) return null
  const read = readRange(range)
  if (read.slices.length === 0 || !read.box) return null
  notes.openDraft({ kind: 'text', slices: read.slices, box: read.box })
  await useAnnotations.getState().apply(notes.color)
  return 'line'
}
