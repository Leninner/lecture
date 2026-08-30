import { useEffect, useState } from 'react'
import { type OutlineEntry, resolveDestination } from '../../lib/pdf'
import { useReader } from '../../store/reader'
import {
  buildSections,
  destinationTop,
  normalizeTop,
  type PlacedEntry,
  type Section,
} from './sections'

const NONE: Section[] = []

interface Resolved {
  /** El índice del que salieron. Se compara por identidad para no servir las
   *  secciones del documento anterior mientras se resuelven las de este. */
  outline: OutlineEntry[]
  sections: Section[]
}

/** Secciones del documento, resueltas una vez por PDF. `undefined` mientras se
 *  están resolviendo; lista vacía cuando el PDF no trae índice —que es la
 *  mitad de los PDFs, y todos los escaneados—.
 *
 *  Las medidas se leen con `getState()` y no como selector a propósito:
 *  `sizes` se va llenando página a página mientras se lee, y suscribirse
 *  volvería a resolver el índice entero en cada render. Con `baseSize` de
 *  respaldo basta: casi ningún documento mezcla tamaños de página. */
export function useSections(): Section[] | undefined {
  const pdf = useReader((s) => s.pdf)
  const outline = useReader((s) => s.outline)
  const [resolved, setResolved] = useState<Resolved | null>(null)

  useEffect(() => {
    if (!pdf || !outline || outline.length === 0) return

    let live = true
    void (async () => {
      const placed: PlacedEntry[] = []
      for (const entry of outline) {
        const dest = await resolveDestination(pdf, entry.dest)
        if (!live) return
        if (!dest) {
          placed.push({ entry, page: null, y: null })
          continue
        }
        const { sizes, baseSize } = useReader.getState()
        const height = sizes[dest.page - 1]?.height ?? baseSize?.height ?? 0
        placed.push({
          entry,
          page: dest.page,
          y: normalizeTop(destinationTop(dest.target), height),
        })
      }
      if (live) setResolved({ outline, sections: buildSections(placed) })
    })()

    return () => {
      live = false
    }
  }, [pdf, outline])

  if (!pdf || !outline) return undefined
  if (outline.length === 0) return NONE
  return resolved?.outline === outline ? resolved.sections : undefined
}
