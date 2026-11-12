import { type Box, linesOf } from './caret'
import type { PageHandle } from './pageRegistry'

/** Un renglón visual de la página, en píxeles relativos a ella. */
export interface Row {
  x: number
  y: number
  w: number
  h: number
}

/** pdf.js no da renglones sino items de texto: un renglón puede venir partido
 *  en varios spans (cambio de fuente, una cursiva, una cifra) y en un PDF a dos
 *  columnas, dos renglones distintos comparten altura. Se juntan los que tienen
 *  el centro a menos de media altura de distancia, que es lo que el ojo lee
 *  como «la misma línea». */
export function groupRows(boxes: readonly Box[]): Row[] {
  const sorted = [...boxes]
    .filter((b) => b.w > 0 && b.h > 0)
    .sort((a, b) => a.y + a.h / 2 - (b.y + b.h / 2))
  const rows: Row[] = []
  for (const box of sorted) {
    const last = rows[rows.length - 1]
    const center = box.y + box.h / 2
    if (last && Math.abs(center - (last.y + last.h / 2)) < Math.min(box.h, last.h) / 2) {
      const right = Math.max(last.x + last.w, box.x + box.w)
      const bottom = Math.max(last.y + last.h, box.y + box.h)
      last.x = Math.min(last.x, box.x)
      last.y = Math.min(last.y, box.y)
      last.w = right - last.x
      last.h = bottom - last.y
    } else {
      rows.push({ ...box })
    }
  }
  return rows
}

/** El renglón más cercano a una `y` de la página, o -1 si no hay ninguno. */
export function rowIndexAt(rows: readonly Row[], y: number): number {
  let best = -1
  let score = Infinity
  rows.forEach((row, i) => {
    const distance = y < row.y ? row.y - y : y > row.y + row.h ? y - row.y - row.h : 0
    if (distance < score) {
      score = distance
      best = i
    }
  })
  return best
}

/** El último renglón que termina por encima de `y`: lo que aún se veía entero
 *  al pie antes de pasar pantalla. */
export function lastRowAbove(rows: readonly Row[], y: number): number {
  let found = -1
  rows.forEach((row, i) => {
    if (row.y + row.h <= y + 1) found = i
  })
  return found
}

/** Medir los renglones cuesta un repaso de todos los divs; se guarda por
 *  handle y se rehace si la página cambió de ancho, que es lo que hace el zoom. */
const cache = new WeakMap<PageHandle, { width: number; rows: Row[] }>()

export function rowsOf(handle: PageHandle): Row[] {
  const width = handle.element.getBoundingClientRect().width
  const held = cache.get(handle)
  if (held && held.width === width && held.rows.length > 0) return held.rows
  const rows = groupRows(linesOf(handle))
  cache.set(handle, { width, rows })
  return rows
}
