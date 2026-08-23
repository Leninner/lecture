import type { PageText } from '../../lib/pageText'

export interface TextRange {
  start: number
  end: number
  current: boolean
}

interface Piece {
  from: number
  to: number
  current: boolean
}

/** Primer item cuyo final cae después de `offset`. Los offsets vienen
 *  ordenados, así que basta con partir por la mitad. */
export function firstItemAfter(page: PageText, offset: number): number {
  let low = 0
  let high = page.starts.length - 1
  let found = page.starts.length
  while (low <= high) {
    const mid = (low + high) >> 1
    if ((page.starts[mid] ?? 0) + (page.lengths[mid] ?? 0) > offset) {
      found = mid
      high = mid - 1
    } else {
      low = mid + 1
    }
  }
  return found
}

function paint(div: HTMLElement, pieces: Piece[]): HTMLElement | null {
  const text = div.textContent ?? ''
  const fragment = document.createDocumentFragment()
  let at = 0
  let currentMark: HTMLElement | null = null

  for (const piece of pieces) {
    const from = Math.max(at, piece.from)
    const to = Math.min(text.length, piece.to)
    if (to <= from) continue
    if (from > at) fragment.append(text.slice(at, from))
    const mark = document.createElement('mark')
    mark.textContent = text.slice(from, to)
    if (piece.current) {
      mark.dataset.current = 'true'
      currentMark = mark
    }
    fragment.append(mark)
    at = to
  }
  if (at < text.length) fragment.append(text.slice(at))

  div.replaceChildren(fragment)
  return currentMark
}

/** Devuelve los divs a texto plano. Como `textContent` de un div ya marcado
 *  devuelve la cadena original, no hace falta guardarla en ningún sitio. */
export function clearMatches(divs: Iterable<HTMLElement>): void {
  for (const div of divs) {
    if (div.firstElementChild) div.replaceChildren(div.textContent ?? '')
  }
}

/** Envuelve en `<mark>` los trozos de cada div que caen dentro de un rango.
 *  Una coincidencia puede repartirse entre varios items del PDF, así que se
 *  recorta contra cada uno. Devuelve los divs tocados y la marca activa. */
export function paintMatches(
  divs: readonly HTMLElement[],
  page: PageText,
  ranges: readonly TextRange[],
): { touched: HTMLElement[]; current: HTMLElement | null } {
  const byDiv = new Map<number, Piece[]>()

  for (const range of ranges) {
    for (let i = firstItemAfter(page, range.start); i < divs.length; i++) {
      const start = page.starts[i] ?? 0
      if (start >= range.end) break
      const length = page.lengths[i] ?? 0
      const from = Math.max(0, range.start - start)
      const to = Math.min(length, range.end - start)
      if (to <= from) continue
      const list = byDiv.get(i)
      const piece: Piece = { from, to, current: range.current }
      if (list) list.push(piece)
      else byDiv.set(i, [piece])
    }
  }

  const touched: HTMLElement[] = []
  let current: HTMLElement | null = null

  for (const [index, pieces] of byDiv) {
    const div = divs[index]
    if (!div) continue
    pieces.sort((a, b) => a.from - b.from)
    const mark = paint(div, pieces)
    if (mark) current = mark
    touched.push(div)
  }

  return { touched, current }
}
