import type { PageSize } from '../../lib/pdf'

/** Aire entre huecos. En los modos que encajan se ve como una franja de fondo
 *  al pasar de página, que es información útil: se nota que te has movido. */
export const GAP = 20

const FALLBACK: PageSize = { width: 612, height: 792 }

export type LayoutMode = 'flow' | 'page' | 'book' | 'swipe'

export interface Shape {
  axis: 'y' | 'x'
  /** Páginas por hueco. Dos solo en `book`. */
  perSlot: 1 | 2
  snap: boolean
}

/** Los cuatro modos no son cuatro implementaciones: son tres ejes de decisión.
 *  `book` es el modo continuo emparejando hojas y `page` es el modo continuo
 *  con huecos del alto de la ventana. Solo `swipe` cambia el eje. */
export const SHAPE: Record<LayoutMode, Shape> = {
  flow: { axis: 'y', perSlot: 1, snap: false },
  page: { axis: 'y', perSlot: 1, snap: true },
  book: { axis: 'y', perSlot: 2, snap: false },
  swipe: { axis: 'x', perSlot: 1, snap: true },
}

export interface Slot {
  /** Índices de página (0-based). Uno, o dos en `book`. */
  pages: number[]
  /** Posición en el eje principal. */
  offset: number
  /** Tamaño en el eje principal. */
  size: number
}

export interface Layout {
  axis: 'y' | 'x'
  slots: Slot[]
  /** Extensión en el eje transversal, márgenes incluidos. */
  cross: number
  /** Total en el eje principal, márgenes incluidos. */
  total: number
  /** Índice de página → índice de hueco. */
  slotOf: number[]
}

export interface LayoutInput {
  pageCount: number
  sizes: (PageSize | null)[]
  baseSize: PageSize | null
  scale: number
  pad: { x: number; top: number; bottom: number }
  /** Área útil del scroller, ya descontadas las barras superpuestas. */
  visible: { width: number; height: number }
}

/** Reparte las páginas en huecos. Con dos por hueco la portada va suelta —1,
 *  luego 2-3, 4-5— como en un libro físico. */
function group(pageCount: number, perSlot: 1 | 2): number[][] {
  if (perSlot === 1) return Array.from({ length: pageCount }, (_, i) => [i])

  const out: number[][] = []
  for (let i = 0; i < pageCount; i++) {
    if (i === 0 || i % 2 === 1) out.push([i])
    else out[out.length - 1]?.push(i)
  }
  return out
}

/** Coloca las páginas en huecos sobre un eje. Función pura: todo lo que
 *  necesita entra por parámetro y nada mira al DOM.
 *
 *  En `flow` produce exactamente los mismos números que producía `PageList`
 *  antes de generalizarse. No es una exigencia estética: es lo que deja que la
 *  suite E2E existente haga de red durante el refactor. Hay un test dorado que
 *  lo comprueba contra el algoritmo viejo. */
export function buildLayout(mode: LayoutMode, input: LayoutInput): Layout {
  const { axis, perSlot, snap } = SHAPE[mode]
  const { pageCount, sizes, baseSize, scale, pad, visible } = input
  const vertical = axis === 'y'

  const dim = (i: number) => {
    const size = sizes[i] ?? baseSize ?? FALLBACK
    return {
      w: Math.floor(size.width * scale),
      h: Math.max(1, Math.floor(size.height * scale)),
    }
  }

  // Los insets son inherentemente de arriba y abajo —las barras lo son—, así
  // que el reparto no es una simple transposición: en horizontal van al eje
  // transversal, y ahí siguen haciendo falta.
  const mainStart = vertical ? pad.top : pad.x
  const mainEnd = vertical ? pad.bottom : pad.x
  const crossPad = vertical ? pad.x * 2 : pad.top + pad.bottom

  // Solo los modos que encajan estiran el hueco hasta llenar la ventana. El
  // `Math.max` de abajo es lo que hace que, al ampliar por encima del ajuste,
  // mande la hoja —y para entonces el snap ya está apagado—.
  const fill = snap ? (vertical ? visible.height : visible.width) : 0

  const slots: Slot[] = []
  const slotOf = new Array<number>(pageCount).fill(0)
  let cursor = mainStart
  let cross = 0

  group(pageCount, perSlot).forEach((pages, index) => {
    const dims = pages.map(dim)
    const main = Math.max(...dims.map((d) => (vertical ? d.h : d.w)))
    const across = vertical
      ? dims.reduce((sum, d) => sum + d.w, 0) + GAP * (dims.length - 1)
      : Math.max(...dims.map((d) => d.h))

    cross = Math.max(cross, across)
    const size = Math.max(main, fill)
    slots.push({ pages, offset: cursor, size })
    cursor += size + GAP
    for (const page of pages) slotOf[page] = index
  })

  return {
    axis,
    slots,
    cross: cross + crossPad,
    total: Math.max(0, cursor - GAP) + mainEnd,
    slotOf,
  }
}

/** Índice del hueco que ocupa una posición del eje principal. */
export function slotAt(slots: readonly Slot[], pos: number): number {
  let low = 0
  let high = slots.length - 1
  // Por encima del último se devuelve el último: pasa al rebotar el scroll al
  // final del documento.
  let found = Math.max(0, high)
  while (low <= high) {
    const mid = (low + high) >> 1
    const slot = slots[mid]
    if (slot && slot.offset + slot.size + GAP <= pos) low = mid + 1
    else {
      found = mid
      high = mid - 1
    }
  }
  return found
}

/** Ancho mínimo para poner dos hojas. Es lo que significa «pantalla ancha», y
 *  es una media query, o sea comprobable. */
export const BOOK_MIN = 1024

export type LayoutPref = 'auto' | LayoutMode

export interface Screen {
  /** `(pointer: coarse)`. El corte honesto no es el tamaño: no hay forma
   *  fiable de distinguir un tablet apaisado de una ventana de escritorio
   *  pequeña, pero sí de saber si hay un dedo. */
  coarse: boolean
  portrait: boolean
  width: number
}

/** Con dedo se pagina, con ratón se hace scroll, y si caben dos hojas se ponen
 *  dos. `swipe` nunca sale de aquí: que la app se pusiera sola en horizontal
 *  sería una sorpresa desagradable, así que es opt-in. */
function auto({ coarse, portrait, width }: Screen): LayoutMode {
  if (!coarse) return 'flow'
  if (portrait) return 'page'
  return width >= BOOK_MIN ? 'book' : 'page'
}

/** Preferencia + pantalla → modo. El recorte se hace al resolver y no al
 *  guardar: girar el tablet tiene que devolver el libro sin que nadie lo
 *  vuelva a elegir. */
export function resolveLayout(pref: LayoutPref, screen: Screen): LayoutMode {
  const mode = pref === 'auto' ? auto(screen) : pref
  // Doble página *es* el modo continuo emparejando hojas: es su pariente.
  return mode === 'book' && screen.width < BOOK_MIN ? 'flow' : mode
}
