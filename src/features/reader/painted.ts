import { useEffect, useMemo } from 'react'
import { mergeRects, normalizeRect, resolveAnchor } from '../../lib/anchor'
import { type AnnotationRecord, markOrphaned, type NormRect } from '../../lib/db'
import type { HighlightId } from '../../lib/highlights'
import { firstItemAfter } from './highlight'
import type { PageHandle } from './pageRegistry'

/** Una anotación lista para pintarse: solo formas y color, sin nada del
 *  registro que el SVG no necesite. */
export interface PaintedNote {
  id: string
  color: HighlightId
  rects: NormRect[]
  /** Se perdió el anclaje: se pinta en gris a partir de los rects guardados. */
  orphaned: boolean
  hasNote: boolean
}

/** Nodo de texto y desplazamiento dentro de un div a partir de un índice de
 *  carácter. Hay que caminar los nodos porque el `<mark>` de la búsqueda deja
 *  de tener el div un único hijo de texto. */
function nodeAt(div: HTMLElement, charOffset: number): { node: Node; offset: number } {
  const walker = document.createTreeWalker(div, NodeFilter.SHOW_TEXT)
  let seen = 0
  let last: Text | null = null
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    if (charOffset <= seen + node.data.length) return { node, offset: charOffset - seen }
    seen += node.data.length
    last = node
  }
  return last ? { node: last, offset: last.data.length } : { node: div, offset: 0 }
}

/** Rango del DOM que cubre `[start, end)` del texto de la página. */
export function rangeForOffsets(handle: PageHandle, start: number, end: number): Range | null {
  const { text, divs } = handle
  let first = -1
  let last = -1

  for (let i = firstItemAfter(text, start); i < divs.length; i++) {
    if ((text.starts[i] ?? 0) >= end) break
    const div = divs[i]
    if (!div?.isConnected || (text.lengths[i] ?? 0) === 0) continue
    if (first === -1) first = i
    last = i
  }
  if (first === -1) return null

  const from = nodeAt(divs[first]!, Math.max(0, start - (text.starts[first] ?? 0)))
  const to = nodeAt(
    divs[last]!,
    Math.min(text.lengths[last] ?? 0, Math.max(0, end - (text.starts[last] ?? 0))),
  )
  const range = document.createRange()
  try {
    range.setStart(from.node, from.offset)
    range.setEnd(to.node, to.offset)
  } catch {
    return null
  }
  return range.collapsed ? null : range
}

/** Rectángulos de un rango, normalizados contra la caja de su página. */
export function rectsForRange(handle: PageHandle, range: Range): NormRect[] {
  const box = handle.element.getBoundingClientRect()
  const out: NormRect[] = []
  for (const rect of range.getClientRects()) {
    if (rect.width <= 0 || rect.height <= 0) continue
    out.push(normalizeRect(rect, box))
  }
  return mergeRects(out)
}

const stored = (note: AnnotationRecord, orphaned: boolean): PaintedNote => ({
  id: note.id,
  color: note.color,
  rects: note.rects,
  orphaned,
  hasNote: Boolean(note.note),
})

/** Re-ancla cada anotación contra el texto que hay ahora en la página y saca
 *  sus formas. Los rects se recalculan del rango vivo, no se leen del registro:
 *  es lo que hace que una anotación re-anclada aparezca en su sitio nuevo. */
export function usePaintedNotes(
  handle: PageHandle | null,
  notes: readonly AnnotationRecord[],
): PaintedNote[] {
  const painted = useMemo(() => {
    if (notes.length === 0) return []
    // Sin capa de texto solo quedan los rects guardados; es también el caso
    // normal de un PDF escaneado.
    if (!handle) return notes.map((note) => stored(note, note.orphaned))

    return notes.map((note) => {
      if (note.quote === null) return stored(note, false)

      const at = resolveAnchor(handle.text, note)
      if (!at.ok) return stored(note, true)

      const range = rangeForOffsets(handle, at.start, at.end)
      const rects = range ? rectsForRange(handle, range) : []
      if (rects.length === 0) return stored(note, true)

      return { ...stored(note, false), rects }
    })
  }, [handle, notes])

  // Perder el anclaje se anota en el registro, pero fuera del cálculo: es un
  // efecto, y `markOrphaned` no escribe si el valor ya es el que toca.
  useEffect(() => {
    if (!handle) return
    for (const note of painted) void markOrphaned(note.id, note.orphaned)
  }, [handle, painted])

  return painted
}
