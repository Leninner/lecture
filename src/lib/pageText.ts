import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist'
import { fold } from './search'

// pdf.js no exporta estos tipos por su nombre; se sacan de la propia firma.
export type TextContent = Awaited<ReturnType<PDFPageProxy['getTextContent']>>
export type TextItem = Extract<TextContent['items'][number], { str: string }>

export interface PageText {
  /** El objeto tal cual lo devuelve pdf.js: es lo que come `TextLayer`. */
  content: TextContent
  /** Texto de la página concatenado en el orden en que pdf.js lo pinta. */
  text: string
  /** El mismo texto plegado para buscar. Misma longitud que `text`. */
  folded: string
  /** Offset donde empieza cada item; `textDivs[i]` cubre `[starts[i], +len)`. */
  starts: number[]
  lengths: number[]
}

// Un mapa por documento: al soltar el PDF se va solo con él. La capa de texto,
// la búsqueda y (en la fase 3) el anclaje de subrayados leen todos de aquí.
const cache = new WeakMap<PDFDocumentProxy, Map<number, Promise<PageText>>>()

function build(content: TextContent): PageText {
  // Solo los items con `str` generan un div; los marcadores de contenido no.
  // Ese filtro deja `items[i]` alineado con `textDivs[i]` de la capa de texto.
  const items = content.items.filter((item): item is TextItem => 'str' in item)
  const starts: number[] = []
  const lengths: number[] = []
  let text = ''

  for (const item of items) {
    starts.push(text.length)
    lengths.push(item.str.length)
    text += item.str
    if (item.hasEOL) text += '\n'
  }

  return { content, text, folded: fold(text), starts, lengths }
}

/** Texto de una página, cacheado: la piden la capa de texto y la búsqueda, y
 *  extraerlo dos veces por página se nota en documentos largos. */
export function getPageText(pdf: PDFDocumentProxy, pageNumber: number): Promise<PageText> {
  let pages = cache.get(pdf)
  if (!pages) {
    pages = new Map()
    cache.set(pdf, pages)
  }
  const cached = pages.get(pageNumber)
  if (cached) return cached

  const pending = (async () => {
    const page = await pdf.getPage(pageNumber)
    return build(await page.getTextContent())
  })()
  pages.set(pageNumber, pending)
  // Un fallo no se queda pegado en el mapa: la siguiente vez se reintenta.
  void pending.catch(() => pages.delete(pageNumber))
  return pending
}
