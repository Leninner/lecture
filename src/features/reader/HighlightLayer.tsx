import { highlightVar } from '../../lib/highlights'
import type { PaintedNote } from './painted'

const pct = (value: number) => `${(value * 100).toFixed(3)}%`

/** Los subrayados de una página, entre el lienzo y la capa de texto.
 *
 *  Va después del `<canvas>` en el DOM y ambos son `absolute` sin z-index, así
 *  que el orden de pintado lo manda el documento: el SVG queda encima del
 *  dibujo. `.textLayer` sí lleva `z-index: 1` y queda por encima del SVG, que
 *  es lo que deja seguir seleccionando texto. El `filter` del tema oscuro crea
 *  contexto de apilamiento solo dentro del lienzo y no toca a sus hermanos.
 *
 *  Sin `viewBox` a propósito: los rects van en porcentaje y `rx` sigue siendo
 *  píxeles de verdad. Con viewBox el redondeo saldría estirado. */
export function HighlightLayer({
  notes,
  selected,
}: {
  notes: readonly PaintedNote[]
  selected: string | null
}) {
  if (notes.length === 0) return null

  return (
    <svg width="100%" height="100%" aria-hidden className="hl-layer pointer-events-none absolute inset-0">
      {notes.map((note) => {
        const active = note.id === selected
        return (
          <g key={note.id} data-annotation={note.id} data-orphaned={note.orphaned || undefined}>
            {note.rects.map((rect, i) => (
              <rect
                key={i}
                x={pct(rect.x)}
                y={pct(rect.y)}
                width={pct(rect.w)}
                height={pct(rect.h)}
                rx="2"
                fill={note.orphaned ? 'var(--c-hl-orphan)' : highlightVar(note.color)}
                stroke={active ? 'var(--c-accent)' : note.orphaned ? 'var(--c-hl-orphan-line)' : 'none'}
                strokeWidth={active ? 1.5 : 1}
                strokeDasharray={!active && note.orphaned ? '3 2' : undefined}
                className="pointer-events-auto cursor-pointer transition-[fill] duration-150 ease-out"
              />
            ))}
          </g>
        )
      })}
    </svg>
  )
}
