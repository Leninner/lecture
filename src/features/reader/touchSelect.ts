import type { NormRect } from '../../lib/db'
import { getPage, livePages } from './pageRegistry'

const pct = (value: number) => `${(value * 100).toFixed(3)}%`

/** Lo cerca que hay que pulsar de un tirador para agarrarlo. Bastante más que
 *  la bolita que se ve: el dedo tapa justo lo que va a coger, así que el blanco
 *  de verdad es el de un dedo y no el del dibujo. */
const GRIP_REACH = 28

/** Cuál de los dos extremos. El de inicio lleva la bolita encima del renglón y
 *  el de fin debajo, como en cualquier libro de la pantalla de al lado: así
 *  ninguna de las dos tapa la palabra que se está ajustando. */
export type GripEnd = 'start' | 'end'

/** Un extremo de lo marcado: en qué página cae y dónde, en fracciones de esa
 *  página. Se guarda así y no en píxeles de pantalla porque el papel se mueve
 *  —al arrastrar cerca del borde corre solo— y el punto de agarre tiene que
 *  seguir valiendo después de que se haya movido. */
interface End {
  page: number
  /** Borde del renglón: el izquierdo en el de inicio, el derecho en el de fin. */
  x: number
  y: number
  h: number
}

/** Los dos extremos de lo que hay pintado ahora mismo, o `null` si no hay
 *  nada. Vive fuera de React igual que la pintura y por el mismo motivo. */
let ends: Record<GripEnd, End> | null = null

/** Pinta los renglones de la selección táctil en curso y los tiradores de sus
 *  extremos.
 *
 *  Con el texto declarado inseleccionable —que es lo que quita la lupa— el
 *  navegador ya no dibuja nada, así que la selección la dibujamos nosotros. Va
 *  a mano y no por el store: cada fotograma del arrastre trae rectángulos
 *  nuevos, y pasarlos por React repintaría la lista de páginas entera.
 *
 *  Los divs se reciclan en vez de crearse y tirarse: al arrastrar, el número de
 *  renglones sube y baja de uno en uno. */
export function paintSelection(byPage: Map<number, NormRect[]>): void {
  ends = endsOf(byPage)
  for (const handle of livePages()) {
    paintRects(handle.overlay, byPage.get(handle.page) ?? [])
    paintGrips(handle.grips, handle.page)
  }
}

function paintRects(overlay: HTMLElement | null, rects: readonly NormRect[]): void {
  if (!overlay) return
  if (rects.length === 0 && overlay.childElementCount === 0) return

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

/** El primer renglón de la primera página y el último de la última. Los
 *  rectángulos llegan de `mergeRects` ya ordenados de arriba abajo, así que
 *  los extremos son el primero y el último de la lista. */
function endsOf(byPage: Map<number, NormRect[]>): Record<GripEnd, End> | null {
  const pages = [...byPage.entries()]
    .filter(([, rects]) => rects.length > 0)
    .sort((a, b) => a[0] - b[0])
  const head = pages[0]
  const tail = pages[pages.length - 1]
  if (!head || !tail) return null

  const first = head[1][0]!
  const last = tail[1][tail[1].length - 1]!
  return {
    start: { page: head[0], x: first.x, y: first.y, h: first.h },
    end: { page: tail[0], x: last.x + last.w, y: last.y, h: last.h },
  }
}

function paintGrips(layer: HTMLElement | null, page: number): void {
  if (!layer) return
  // Una selección corta tiene los dos extremos en la misma página; una larga,
  // uno en cada punta y ninguno en las de en medio.
  const mine: GripEnd[] = []
  if (ends?.start.page === page) mine.push('start')
  if (ends?.end.page === page) mine.push('end')

  if (mine.length === 0) {
    if (layer.childElementCount > 0) layer.replaceChildren()
    return
  }
  while (layer.childElementCount > mine.length) layer.lastElementChild?.remove()
  while (layer.childElementCount < mine.length) layer.append(document.createElement('div'))

  mine.forEach((which, i) => {
    const at = ends![which]
    const el = layer.children[i] as HTMLElement
    el.className = which === 'start' ? 'grip-start' : 'grip-end'
    el.style.left = pct(at.x)
    el.style.top = pct(at.y)
    el.style.height = pct(at.h)
  })
}

/** Dónde cae ahora mismo la bolita de un tirador, en coordenadas de pantalla.
 *  Se recalcula contra la caja de la página en cada consulta: entre pintarlo y
 *  agarrarlo el papel ha podido moverse. */
function gripPoint(which: GripEnd): { x: number; y: number } | null {
  const at = ends?.[which]
  if (!at) return null
  const handle = getPage(at.page)
  if (!handle) return null
  const box = handle.element.getBoundingClientRect()
  if (box.width <= 0 || box.height <= 0) return null
  const y = which === 'start' ? at.y : at.y + at.h
  return { x: box.x + at.x * box.width, y: box.y + y * box.height }
}

/** Qué tirador hay bajo un punto de la pantalla, o `null` si ninguno está a
 *  tiro. Con los dos cerca gana el más próximo: en una selección de una sola
 *  palabra se tocan, y ahí lo que decide es hacia dónde va el dedo. */
export function gripUnder(x: number, y: number): GripEnd | null {
  let best: GripEnd | null = null
  let score = GRIP_REACH * GRIP_REACH
  for (const which of ['start', 'end'] as const) {
    const point = gripPoint(which)
    if (!point) continue
    const distance = (point.x - x) ** 2 + (point.y - y) ** 2
    if (distance <= score) {
      score = distance
      best = which
    }
  }
  return best
}

export function clearSelectionPaint(): void {
  ends = null
  for (const handle of livePages()) {
    if (handle.overlay?.childElementCount) handle.overlay.replaceChildren()
    if (handle.grips?.childElementCount) handle.grips.replaceChildren()
  }
}
