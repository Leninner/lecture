import {
  describeAnchor,
  mergeRects,
  normalizeRect,
  type PageSelection,
} from '../../lib/anchor'
import type { NormRect } from '../../lib/db'
import { livePages, type PageHandle } from './pageRegistry'

export type { PageSelection }

export interface SelectionRead {
  /** Una selección que cruza dos páginas se parte en un trozo por página: son
   *  capas de texto distintas y cada una se ancla contra su propio texto.
   *  Recortar a la primera perdería, sin avisar, la mitad de lo que se marcó. */
  slices: PageSelection[]
  /** Caja de la selección en coordenadas de pantalla, para colocar el popover. */
  box: DOMRect | null
}

const EMPTY: SelectionRead = { slices: [], box: null }

/** Caracteres desde el principio del div hasta (nodo, offset). `toString()`
 *  concatena los nodos de texto, así que el `<mark>` de la búsqueda —que parte
 *  el div en varios hijos— sale gratis. */
function charOffsetIn(div: HTMLElement, node: Node, offset: number): number {
  const range = document.createRange()
  range.selectNodeContents(div)
  try {
    range.setEnd(node, offset)
  } catch {
    return 0
  }
  return range.toString().length
}

/** Offset de un punto del DOM sobre el texto de la página, o `null` si el
 *  punto no cae dentro de ningún item de esta página. */
function pointOffset(handle: PageHandle, node: Node, offset: number): number | null {
  let el: Element | null =
    node.nodeType === Node.TEXT_NODE ? node.parentElement : (node as Element)

  while (el) {
    const i = handle.index.get(el as HTMLElement)
    if (i !== undefined) {
      const length = handle.text.lengths[i] ?? 0
      const within = Math.min(charOffsetIn(el as HTMLElement, node, offset), length)
      return (handle.text.starts[i] ?? 0) + within
    }
    if (el === handle.element) return null
    el = el.parentElement
  }
  return null
}

/** Trozo de una página que toca la selección. Cuando un extremo no cae en esta
 *  página —porque la selección viene de la anterior o sigue en la siguiente—
 *  se estira hasta el borde de lo que sí queda dentro. */
function sliceForPage(range: Range, pageNumber: number, handle: PageHandle): PageSelection | null {
  const { divs, text } = handle
  let first = -1
  let last = -1
  for (let i = 0; i < divs.length; i++) {
    const div = divs[i]!
    // Un item con `str` vacío tiene div pero nunca se añadió al documento.
    if (!div.isConnected || !range.intersectsNode(div)) continue
    if (first === -1) first = i
    last = i
  }
  if (first === -1) return null

  let start = pointOffset(handle, range.startContainer, range.startOffset)
  if (start === null) start = text.starts[first] ?? 0
  let end = pointOffset(handle, range.endContainer, range.endOffset)
  if (end === null) end = (text.starts[last] ?? 0) + (text.lengths[last] ?? 0)

  // Los bordes se limpian: soltar el ratón en el margen arrastra el salto de
  // línea siguiente y la cita saldría con una cola en blanco.
  while (start < end && /\s/.test(text.text[start] ?? '')) start++
  while (end > start && /\s/.test(text.text[end - 1] ?? '')) end--
  if (end <= start) return null

  return { page: pageNumber, ...describeAnchor(text, start, end), rects: [] }
}

/** Cada rectángulo de la selección va a la página que lo contiene: se mira su
 *  centro contra la caja de cada `.pdf-page`. */
function rectsByPage(range: Range, handles: readonly PageHandle[]): Map<number, NormRect[]> {
  const boxes = handles.map((handle) => [handle.page, handle.element.getBoundingClientRect()] as const)
  const out = new Map<number, NormRect[]>()

  for (const rect of range.getClientRects()) {
    if (rect.width <= 0 || rect.height <= 0) continue
    const cx = rect.x + rect.width / 2
    const cy = rect.y + rect.height / 2
    const hit = boxes.find(
      ([, box]) => cx >= box.x && cx <= box.right && cy >= box.y && cy <= box.bottom,
    )
    if (!hit) continue
    const list = out.get(hit[0])
    const norm = normalizeRect(rect, hit[1])
    if (list) list.push(norm)
    else out.set(hit[0], [norm])
  }
  return out
}

/** Union de los rectángulos de la selección, en coordenadas de pantalla. */
function unionBox(range: Range): DOMRect | null {
  let left = Infinity
  let top = Infinity
  let right = -Infinity
  let bottom = -Infinity
  for (const rect of range.getClientRects()) {
    if (rect.width <= 0 || rect.height <= 0) continue
    left = Math.min(left, rect.x)
    top = Math.min(top, rect.y)
    right = Math.max(right, rect.right)
    bottom = Math.max(bottom, rect.bottom)
  }
  if (left === Infinity) return null
  return new DOMRect(left, top, right - left, bottom - top)
}

/** Reparte un rango por páginas: la cita anclada de cada una y la caja donde
 *  colocar el popover. */
export function readRange(range: Range): SelectionRead {
  const handles = livePages()
  if (handles.length === 0) return EMPTY

  const rects = rectsByPage(range, handles)
  const slices: PageSelection[] = []

  for (const handle of handles) {
    const slice = sliceForPage(range, handle.page, handle)
    if (!slice) continue
    const merged = mergeRects(rects.get(handle.page) ?? [])
    // Sin rectángulos no hay nada que pintar ni a lo que caer si se pierde el
    // anclaje: mejor no guardar una anotación invisible.
    if (merged.length === 0) continue
    slices.push({ ...slice, rects: merged })
  }

  if (slices.length === 0) return EMPTY
  return { slices, box: unionBox(range) }
}

/** Lee la selección del navegador y la reparte por páginas. */
export function readSelection(): SelectionRead {
  const selection = window.getSelection()
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return EMPTY
  return readRange(selection.getRangeAt(0))
}

/** Solo los rectángulos, ya fundidos y en coordenadas de página. Es lo que se
 *  pinta mientras el dedo sigue arrastrando: anclar la cita obliga a repasar
 *  todos los divs de cada página, y eso no cabe en un fotograma. */
export function selectionRects(range: Range): Map<number, NormRect[]> {
  const out = new Map<number, NormRect[]>()
  for (const [page, rects] of rectsByPage(range, livePages())) {
    const merged = mergeRects(rects)
    if (merged.length > 0) out.set(page, merged)
  }
  return out
}

export function clearSelection(): void {
  window.getSelection()?.removeAllRanges()
}
