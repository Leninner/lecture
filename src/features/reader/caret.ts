import { livePages, type PageHandle } from './pageRegistry'

const SPACE = /\s/

/** La palabra que toca un offset dentro de un texto. Es lo que convierte un
 *  arrastre con el dedo en una selección utilizable: el pulgar tapa el renglón
 *  entero y afinar al carácter sería pedirle una puntería que no tiene.
 *
 *  Si el punto cae en un hueco se coge la palabra de la izquierda —la que se
 *  acaba de pasar— y solo si no hay ninguna, la de la derecha. Devuelve un
 *  rango vacío cuando no queda ninguna palabra a la que agarrarse. */
export function wordAt(text: string, at: number): { start: number; end: number } {
  const i = Math.min(Math.max(0, at), text.length)
  let start = i
  let end = i
  while (start > 0 && !SPACE.test(text[start - 1]!)) start--
  while (end < text.length && !SPACE.test(text[end]!)) end++
  if (end > start) return { start, end }

  let left = i
  while (left > 0 && SPACE.test(text[left - 1]!)) left--
  if (left > 0) {
    let from = left
    while (from > 0 && !SPACE.test(text[from - 1]!)) from--
    return { start: from, end: left }
  }

  let right = i
  while (right < text.length && SPACE.test(text[right]!)) right++
  let to = right
  while (to < text.length && !SPACE.test(text[to]!)) to++
  return { start: right, end: to }
}

/** Offset en caracteres → punto del DOM. Un `<mark>` de la búsqueda parte el
 *  div en varios nodos de texto, así que hay que ir sumando por el camino. */
export function pointAt(div: HTMLElement, offset: number): { node: Node; offset: number } {
  const walker = document.createTreeWalker(div, NodeFilter.SHOW_TEXT)
  let seen = 0
  let last: Text | null = null
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node as Text
    if (offset <= seen + text.data.length) return { node: text, offset: offset - seen }
    seen += text.data.length
    last = text
  }
  return last ? { node: last, offset: last.data.length } : { node: div, offset: 0 }
}

/** Offset del carácter que hay bajo una `x` de pantalla dentro de un renglón.
 *
 *  Se mide en vez de estimarse: `caretRangeFromPoint` no está en todos los
 *  navegadores con el mismo nombre y falla en cuanto el punto cae en el hueco
 *  entre dos spans, y una regla de tres sobre el ancho mentiría porque pdf.js
 *  estira cada span con un `scaleX` distinto para cuadrar con el PDF. Midiendo
 *  el borde del prefijo hacen falta unas siete medidas por renglón. */
export function offsetAtX(div: HTMLElement, x: number): number {
  const text = div.textContent ?? ''
  const box = div.getBoundingClientRect()
  const head = pointAt(div, 0)
  const range = document.createRange()

  /** Dónde cae el cursor tras `at` caracteres. */
  const edge = (at: number): number => {
    if (at <= 0) return box.left
    const tail = pointAt(div, at)
    range.setStart(head.node, head.offset)
    range.setEnd(tail.node, tail.offset)
    const rects = range.getClientRects()
    return rects[rects.length - 1]?.right ?? box.left
  }

  // El mayor offset cuyo cursor aún no ha pasado de `x`.
  let low = 0
  let high = text.length
  while (low < high) {
    const mid = (low + high) >> 1
    if (edge(mid + 1) <= x) low = mid + 1
    else high = mid
  }
  return low
}

/** Una caja en píxeles relativos a su página. */
export interface Box {
  x: number
  y: number
  w: number
  h: number
}

/** Un renglón de la capa de texto, en píxeles relativos a su página. */
export interface LineBox extends Box {
  div: HTMLElement
}

/** Las cajas se guardan por página y por gesto: medirlas cuesta un repaso de
 *  todos los divs, pero mientras el dedo arrastra nada se recoloca, así que
 *  vale para todo el arrastre. Va contra el handle y no contra el número de
 *  página: al virtualizar, una página que vuelve trae divs nuevos. */
export type Lines = WeakMap<PageHandle, LineBox[]>

export function linesOf(handle: PageHandle): LineBox[] {
  const origin = handle.element.getBoundingClientRect()
  const out: LineBox[] = []
  for (const div of handle.divs) {
    // Un item con `str` vacío tiene div pero nunca se añadió al documento.
    if (!div.isConnected) continue
    const box = div.getBoundingClientRect()
    if (box.width <= 0 || box.height <= 0) continue
    out.push({ div, x: box.x - origin.x, y: box.y - origin.y, w: box.width, h: box.height })
  }
  return out
}

/** Distancia de un punto a una caja por un eje; 0 si cae dentro. */
const gap = (value: number, from: number, to: number): number =>
  value < from ? from - value : value > to ? value - to : 0

/** La página bajo el punto, o la más cercana. Arrastrando hacia el borde el
 *  dedo se sale del papel a menudo —al margen, al hueco entre hojas— y ahí se
 *  sigue queriendo seleccionar, no dejar de hacerlo. */
export function pageAt(x: number, y: number): PageHandle | null {
  let best: PageHandle | null = null
  let score = Infinity
  for (const handle of livePages()) {
    const box = handle.element.getBoundingClientRect()
    if (box.width <= 0 || box.height <= 0) continue
    const distance = gap(y, box.y, box.bottom) + gap(x, box.x, box.right)
    if (distance === 0) return handle
    if (distance < score) {
      score = distance
      best = handle
    }
  }
  return best
}

/** Renglón más cercano. La distancia vertical pesa cuatro veces: quien
 *  arrastra un poco alto quiere el renglón de al lado, no el final del de más
 *  allá, que en horizontal está más cerca. */
const VERTICAL_BIAS = 4

function lineAt(lines: readonly LineBox[], x: number, y: number): LineBox | null {
  let best: LineBox | null = null
  let score = Infinity
  for (const line of lines) {
    const distance =
      gap(y, line.y, line.y + line.h) * VERTICAL_BIAS + gap(x, line.x, line.x + line.w)
    if (distance < score) {
      score = distance
      best = line
    }
  }
  return best
}

/** Un extremo de la selección: la palabra que el dedo está tocando. */
export interface Grip {
  div: HTMLElement
  start: number
  end: number
}

/** La palabra bajo un punto de pantalla, o `null` si ahí no hay página viva. */
export function gripAt(x: number, y: number, cache: Lines): Grip | null {
  const handle = pageAt(x, y)
  if (!handle) return null
  let lines = cache.get(handle)
  if (!lines) {
    lines = linesOf(handle)
    cache.set(handle, lines)
  }
  const origin = handle.element.getBoundingClientRect()
  const line = lineAt(lines, x - origin.x, y - origin.y)
  if (!line) return null

  const at = offsetAtX(line.div, x)
  const word = wordAt(line.div.textContent ?? '', at)
  // Un renglón que es todo espacios no da palabra: se coge entero y ya lo
  // recortará el anclaje, que se come los bordes en blanco.
  if (word.end > word.start) return { div: line.div, ...word }
  return { div: line.div, start: 0, end: (line.div.textContent ?? '').length }
}

const rangeOf = (grip: Grip): Range => {
  const range = document.createRange()
  const start = pointAt(grip.div, grip.start)
  const end = pointAt(grip.div, grip.end)
  range.setStart(start.node, start.offset)
  range.setEnd(end.node, end.offset)
  return range
}

/** Los dos extremos puestos en el orden del documento. Hace falta porque el
 *  ancla y la cabeza están del revés en cuanto se arrastra hacia atrás, y hay
 *  dos cosas que sí necesitan saber cuál va delante: el rango, y agarrar un
 *  tirador —el que se coge pasa a ser la cabeza y el otro se queda de ancla—. */
export function orderGrips(a: Grip, b: Grip): { from: Grip; to: Grip } | null {
  if (!a.div.isConnected || !b.div.isConnected) return null
  const forward = rangeOf(a).compareBoundaryPoints(Range.START_TO_START, rangeOf(b)) <= 0
  return forward ? { from: a, to: b } : { from: b, to: a }
}

/** El rango que va de una palabra a otra, en el orden del documento. Cubre las
 *  dos enteras vayan como vayan: al arrastrar hacia atrás el ancla sigue
 *  dentro, igual que en la selección nativa. */
export function spanOf(anchor: Grip, head: Grip): Range | null {
  const ends = orderGrips(anchor, head)
  if (!ends) return null
  const from = rangeOf(ends.from)
  const to = rangeOf(ends.to)
  const out = document.createRange()
  out.setStart(from.startContainer, from.startOffset)
  out.setEnd(to.endContainer, to.endOffset)
  return out
}

/** La palabra siguiente o anterior a la cabeza, cruzando de un trozo de
 *  renglón al siguiente y de página en página. */
export function nextWord(from: Grip, dir: 1 | -1, divs: readonly HTMLElement[]): Grip | null {
  const text = from.div.textContent ?? ''
  if (dir === 1) {
    let i = from.end
    while (i < text.length && SPACE.test(text[i]!)) i++
    if (i < text.length) return { div: from.div, ...wordAt(text, i) }
  } else {
    let i = from.start
    while (i > 0 && SPACE.test(text[i - 1]!)) i--
    if (i > 0) return { div: from.div, ...wordAt(text, i - 1) }
  }
  let at = divs.indexOf(from.div) + dir
  while (at >= 0 && at < divs.length) {
    const div = divs[at]!
    const t = div.textContent ?? ''
    if (dir === 1) {
      let i = 0
      while (i < t.length && SPACE.test(t[i]!)) i++
      if (i < t.length) return { div, ...wordAt(t, i) }
    } else {
      let i = t.length
      while (i > 0 && SPACE.test(t[i - 1]!)) i--
      if (i > 0) return { div, ...wordAt(t, i - 1) }
    }
    at += dir
  }
  return null
}
