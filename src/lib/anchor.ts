import type { NormRect } from './db'
import type { PageText } from './pageText'
import { findMatches, fold } from './search'

/** Caracteres de contexto a cada lado de la cita. Suficiente para desempatar
 *  una frase repetida sin engordar cada registro. */
export const CONTEXT = 32

export interface Anchor {
  quote: string
  prefix: string
  suffix: string
  startOffset: number
  endOffset: number
}

/** Lo que hace falta guardar para volver a encontrar un trozo de página.
 *  `page.text` es el sistema de coordenadas, no el DOM: los `\n` que mete
 *  `hasEOL` no existen como nodos, así que `Selection.toString()` y
 *  `text.slice(start, end)` no coinciden y manda el segundo. */
export function describeAnchor(page: PageText, start: number, end: number): Anchor {
  return {
    quote: page.text.slice(start, end),
    prefix: page.text.slice(Math.max(0, start - CONTEXT), start),
    suffix: page.text.slice(end, end + CONTEXT),
    startOffset: start,
    endOffset: end,
  }
}

/** Un trozo de selección ya resuelto contra una página. Vive aquí y no en el
 *  lector porque lo consumen tanto la UI como el store. */
export interface PageSelection extends Anchor {
  page: number
  rects: NormRect[]
}

export interface AnchorLike {
  quote: string | null
  prefix: string | null
  suffix: string | null
  startOffset: number | null
  endOffset: number | null
}

export type Resolved =
  | { ok: true; start: number; end: number; exact: boolean }
  | { ok: false }

/** De todas las apariciones, la que cae más cerca de donde estaba. Un párrafo
 *  repetido en la misma página se resuelve por proximidad, no por orden. */
function nearest(hits: readonly number[], to: number): number | null {
  let best: number | null = null
  let distance = Infinity
  for (const at of hits) {
    const gap = Math.abs(at - to)
    if (gap < distance) {
      distance = gap
      best = at
    }
  }
  return best
}

/** Re-anclaje en cascada:
 *  1. los offsets guardados, si el texto que hay ahí sigue siendo la cita;
 *  2. `prefix + quote + suffix` en la página, degradando el contexto;
 *  3. nada — quien llame se queda con los `rects` y la marca de huérfana.
 *
 *  Nunca reescribe los offsets: buscar en una página cuesta un `indexOf` y
 *  tocar el registro ensuciaría `updatedAt`, que es lo que el panel enseña
 *  como «hace 4 min». */
export function resolveAnchor(page: PageText, note: AnchorLike): Resolved {
  const quote = note.quote
  if (!quote) return { ok: false }

  const { startOffset, endOffset } = note
  // Los offsets se comprueban antes de creérselos: `slice` cuenta los negativos
  // desde el final, así que un −4 devolvería la cita de verdad y se daría por
  // bueno un `start` que no señala a ninguna parte. Un JSON tocado a mano —o un
  // sync futuro— puede traerlos, y ahí abajo nadie los vuelve a mirar.
  const usable =
    startOffset !== null &&
    endOffset !== null &&
    Number.isFinite(startOffset) &&
    Number.isFinite(endOffset) &&
    startOffset >= 0 &&
    endOffset >= startOffset

  if (usable && page.text.slice(startOffset, endOffset) === quote) {
    return { ok: true, start: startOffset, end: endOffset, exact: true }
  }

  const prefix = note.prefix ?? ''
  const suffix = note.suffix ?? ''
  // De más contexto a menos: el primero que aparezca gana.
  const tries: Array<{ needle: string; inner: number }> = []
  if (prefix && suffix) tries.push({ needle: fold(prefix + quote + suffix), inner: prefix.length })
  if (prefix) tries.push({ needle: fold(prefix + quote), inner: prefix.length })
  if (suffix) tries.push({ needle: fold(quote + suffix), inner: 0 })
  tries.push({ needle: fold(quote), inner: 0 })

  // Desde dónde se mide la cercanía. Si los offsets no valían, desde el
  // principio de la página: es lo mismo que hace un registro sin ellos.
  const target = usable ? startOffset : 0
  for (const { needle, inner } of tries) {
    const at = nearest(findMatches(page.folded, needle), Math.max(0, target - inner))
    if (at === null) continue
    const start = at + inner
    return { ok: true, start, end: start + quote.length, exact: false }
  }
  return { ok: false }
}

// ───────────────────────────── Rectángulos ─────────────────────────────

interface Box {
  x: number
  y: number
  width: number
  height: number
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value))

/** Un rectángulo de pantalla llevado a 0–1 sobre la caja de la página. Como la
 *  caja mide `size * scale`, el resultado no depende del zoom. */
export function normalizeRect(rect: Box, box: Box): NormRect {
  if (box.width <= 0 || box.height <= 0) return { x: 0, y: 0, w: 0, h: 0 }
  const x = clamp01((rect.x - box.x) / box.width)
  const y = clamp01((rect.y - box.y) / box.height)
  const right = clamp01((rect.x + rect.width - box.x) / box.width)
  const bottom = clamp01((rect.y + rect.height - box.y) / box.height)
  return { x, y, w: Math.max(0, right - x), h: Math.max(0, bottom - y) }
}

/** Se consideran de la misma línea si se solapan en vertical más de la mitad
 *  del más bajo: así un superíndice sigue contando como parte de su renglón. */
const LINE_OVERLAP = 0.5
/** Hueco máximo que se traga al fundir: un espacio entre palabras. */
const GAP = 0.008

const sameLine = (a: NormRect, b: NormRect): boolean =>
  Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > LINE_OVERLAP * Math.min(a.h, b.h)

const touches = (a: NormRect, b: NormRect): boolean =>
  Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w) <= GAP

/** Funde los fragmentos de un mismo renglón en una barra continua. La capa de
 *  texto pone un span por item del PDF, así que una frase subrayada llega
 *  partida en media docena de trozos pegados. */
export function mergeRects(input: readonly NormRect[]): NormRect[] {
  const out: NormRect[] = []
  const rects = input
    .filter((r) => r.w > 0.0004 && r.h > 0.0004)
    .sort((a, b) => a.y - b.y || a.x - b.x)

  for (const rect of rects) {
    // Contra todos los ya fundidos, no solo el último: un renglón puede llegar
    // desordenado si el PDF pinta un superíndice antes que su palabra.
    const host = out.find((other) => sameLine(other, rect) && touches(other, rect))
    if (!host) {
      out.push({ ...rect })
      continue
    }
    const right = Math.max(host.x + host.w, rect.x + rect.w)
    const bottom = Math.max(host.y + host.h, rect.y + rect.h)
    host.x = Math.min(host.x, rect.x)
    host.y = Math.min(host.y, rect.y)
    host.w = right - host.x
    host.h = bottom - host.y
  }
  return out.sort((a, b) => a.y - b.y || a.x - b.x)
}

/** Caja que envuelve a todos. La usa el popover para colocarse. */
export function boundingBox(rects: readonly NormRect[]): NormRect | null {
  if (rects.length === 0) return null
  let left = 1
  let top = 1
  let right = 0
  let bottom = 0
  for (const r of rects) {
    left = Math.min(left, r.x)
    top = Math.min(top, r.y)
    right = Math.max(right, r.x + r.w)
    bottom = Math.max(bottom, r.y + r.h)
  }
  return { x: left, y: top, w: right - left, h: bottom - top }
}
