import type { PageText } from '../../lib/pageText'

export interface PageHandle {
  page: number
  element: HTMLElement
  /** Capa vacía donde se pinta la selección táctil en curso. La rinde React
   *  —para que no le desordene los hermanos— pero sus hijos los pone y los
   *  quita `touchSelect` a mano: dibujar renglones por el store repintaría la
   *  lista de páginas entera en cada fotograma del arrastre. */
  overlay: HTMLElement | null
  /** Y la de los dos tiradores de los extremos. Va aparte de `overlay` porque
   *  los renglones se mezclan en multiply con las letras del lienzo y los
   *  tiradores no: son cromo, no rotulador, y multiplicarlos los apagaría. */
  grips: HTMLElement | null
  /** `textDivs` tal cual los deja `TextLayer`: van 1:1 con `starts`/`lengths`.
   *  Los items con `str` vacío tienen div pero nunca se añaden al documento. */
  divs: readonly HTMLElement[]
  /** div → su índice. Un `<mark>` de la búsqueda parte el div en varios nodos,
   *  así que hay que poder subir desde cualquier nodo hasta su span. */
  index: Map<HTMLElement, number>
  text: PageText
}

export function makeHandle(
  page: number,
  element: HTMLElement,
  overlay: HTMLElement | null,
  grips: HTMLElement | null,
  divs: readonly HTMLElement[],
  text: PageText,
): PageHandle {
  const index = new Map<HTMLElement, number>()
  divs.forEach((div, i) => index.set(div, i))
  return { page, element, overlay, grips, divs, index, text }
}

/** Vive fuera de React a propósito, igual que los testigos del store: una
 *  selección puede cruzar dos páginas y ningún `PageView` es dueño del gesto. */
const pages = new Map<number, PageHandle>()

export function registerPage(handle: PageHandle): () => void {
  pages.set(handle.page, handle)
  return () => {
    // Solo si sigue siendo el suyo: al re-renderizar, el nuevo ya se registró.
    if (pages.get(handle.page) === handle) pages.delete(handle.page)
  }
}

export const getPage = (page: number): PageHandle | null => pages.get(page) ?? null

/** Las páginas con capa de texto viva, en orden. */
export const livePages = (): PageHandle[] =>
  [...pages.values()].sort((a, b) => a.page - b.page)
