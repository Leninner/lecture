/** Secciones del documento a partir del índice del PDF, para agrupar las
 *  anotaciones por el subtítulo bajo el que caen y no solo por página.
 *
 *  Vive aquí y no en `lib/pdf.ts` porque es lógica pura sobre arrays: ese
 *  módulo monta el worker de pdf.js y lee `document.baseURI` al importarse, y
 *  eso no se puede cargar en las unitarias. Aquí solo entran tipos. */

import type { OutlineEntry } from '../../lib/pdf'

/** Dónde guarda el `top` cada tipo de destino. Los que faltan —/Fit, /FitB,
 *  /FitV, /FitBV— no fijan vertical: encuadran la página o solo el eje X. */
const TOP_INDEX: Record<string, number> = {
  // [ref, /XYZ, left, top, zoom]
  XYZ: 3,
  // [ref, /FitH, top]
  FitH: 2,
  FitBH: 2,
  // [ref, /FitR, left, bottom, right, top]
  FitR: 5,
}

/** El `top` de un destino, en espacio PDF (origen abajo-izquierda), o `null`
 *  si el destino no fija una vertical. La página sale del índice 0 y esto lee
 *  el resto: sin ello, dos secciones que arrancan en la misma hoja son
 *  indistinguibles y todo lo de esa página caería bajo la primera. */
export function destinationTop(dest: readonly unknown[]): number | null {
  const kind = dest[1]
  if (typeof kind !== 'object' || kind === null || !('name' in kind)) return null

  const at = TOP_INDEX[String((kind as { name: unknown }).name)]
  if (at === undefined) return null

  // Un /XYZ admite null en cualquier coordenada: significa «deja esa como
  // está», no «cero». Tratarlo como 0 mandaría la sección al borde de arriba.
  const top = dest[at]
  return typeof top === 'number' ? top : null
}

export interface Section {
  id: string
  title: string
  /** Nivel de anidamiento del índice, para la sangría. */
  depth: number
  page: number
  /** Fracción 0–1 desde arriba de la página. `null` cuando el destino no fija
   *  vertical y la sección se toma desde el borde de arriba. */
  y: number | null
}

/** La sección que contiene un punto de la página, o `null` si cae antes de la
 *  primera. `sections` tiene que venir en orden de documento. */
export function sectionAt(
  sections: readonly Section[],
  page: number,
  y: number,
): Section | null {
  let found: Section | null = null
  for (const section of sections) {
    if (section.page > page) break
    if (section.page === page && (section.y ?? 0) > y) break
    found = section
  }
  return found
}

/** El `top` de un destino como fracción 0–1 desde arriba de la página. El
 *  espacio PDF cuenta desde abajo, así que hay que voltearlo contra la altura
 *  del viewport a escala 1 —la misma con la que se normalizan los rects de las
 *  anotaciones—. Se recorta: hay PDFs cuyo destino apunta fuera de la caja. */
export function normalizeTop(top: number | null, height: number): number | null {
  if (top === null || height <= 0) return null
  return Math.min(1, Math.max(0, 1 - top / height))
}

/** Una entrada del índice ya resuelta contra el documento. `page` es `null`
 *  cuando el destino está roto, que en PDFs viejos pasa más de lo que parece. */
export interface PlacedEntry {
  entry: OutlineEntry
  page: number | null
  y: number | null
}

/** Las secciones en orden de documento. El índice se recorre en profundidad y
 *  casi siempre sale ordenado, pero nada en el formato lo obliga y `sectionAt`
 *  sí lo necesita, así que se ordena aquí y no se confía. */
export function buildSections(placed: readonly PlacedEntry[]): Section[] {
  return placed
    .filter((item): item is PlacedEntry & { page: number } => item.page !== null)
    .map(({ entry, page, y }) => ({
      id: entry.id,
      title: entry.title,
      depth: entry.depth,
      page,
      y,
    }))
    .sort((a, b) => a.page - b.page || (a.y ?? 0) - (b.y ?? 0))
}
