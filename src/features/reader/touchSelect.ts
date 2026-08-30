import type { NormRect } from '../../lib/db'
import { livePages } from './pageRegistry'

const pct = (value: number) => `${(value * 100).toFixed(3)}%`

/** Pinta los renglones de la selección táctil en curso.
 *
 *  Con el texto declarado inseleccionable —que es lo que quita la lupa— el
 *  navegador ya no dibuja nada, así que la selección la dibujamos nosotros. Va
 *  a mano y no por el store: cada fotograma del arrastre trae rectángulos
 *  nuevos, y pasarlos por React repintaría la lista de páginas entera.
 *
 *  Los divs se reciclan en vez de crearse y tirarse: al arrastrar, el número de
 *  renglones sube y baja de uno en uno. */
export function paintSelection(byPage: Map<number, NormRect[]>): void {
  for (const handle of livePages()) {
    const overlay = handle.overlay
    if (!overlay) continue
    const rects = byPage.get(handle.page) ?? []
    if (rects.length === 0 && overlay.childElementCount === 0) continue

    while (overlay.childElementCount > rects.length) overlay.lastElementChild?.remove()
    while (overlay.childElementCount < rects.length) {
      overlay.append(document.createElement('div'))
    }
    rects.forEach((rect, i) => {
      const el = overlay.children[i] as HTMLElement
      el.style.left = pct(rect.x)
      el.style.top = pct(rect.y)
      el.style.width = pct(rect.w)
      el.style.height = pct(rect.h)
    })
  }
}

export function clearSelectionPaint(): void {
  for (const handle of livePages()) {
    if (handle.overlay?.childElementCount) handle.overlay.replaceChildren()
  }
}
