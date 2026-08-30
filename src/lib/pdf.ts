import { getDocument, GlobalWorkerOptions, PasswordResponses, PDFDateString } from 'pdfjs-dist'
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist'
// El build .min: Vite copia el worker tal cual (no lo pasa por rollup), así que
// el no minificado se serviría con sus 2,2 MB.
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

// Worker empaquetado por Vite y servido desde el propio origen. Nada de CDN.
GlobalWorkerOptions.workerSrc = workerUrl

// Absoluta a propósito. Con `base: './'`, BASE_URL es `./` y estas rutas las
// resuelve el *worker*, no la página: `fetch('./pdfjs/…')` allí dentro contaría
// desde `assets/pdf.worker…mjs` y se iría a buscar `assets/pdfjs/`. Resolverla
// aquí contra `document.baseURI` la deja igual de válida en los dos lados.
const base = new URL(`${import.meta.env.BASE_URL}pdfjs/`, document.baseURI).href

/** Recursos que pdf.js pide en caliente. Si faltan intenta ir a la red y la
 *  página se rompe en silencio, así que van copiados en public/pdfjs. */
const ASSETS = {
  cMapUrl: `${base}cmaps/`,
  cMapPacked: true,
  standardFontDataUrl: `${base}standard_fonts/`,
  wasmUrl: `${base}wasm/`,
  iccUrl: `${base}iccs/`,
} as const

export type PdfError =
  | { kind: 'password-required' }
  | { kind: 'password-wrong' }
  | { kind: 'corrupt'; detail: string }
  | { kind: 'unknown'; detail: string }

export type LoadResult = { ok: true; doc: PDFDocumentProxy } | { ok: false; error: PdfError }

export function describeError(error: PdfError): string {
  switch (error.kind) {
    case 'password-required':
      return 'Este PDF está protegido con contraseña.'
    case 'password-wrong':
      return 'La contraseña no es correcta.'
    case 'corrupt':
      return 'No se pudo leer el archivo. Parece dañado o no es un PDF válido.'
    case 'unknown':
      return 'No se pudo abrir el archivo.'
  }
}

function toPdfError(err: unknown): PdfError {
  const e = err as { name?: string; code?: number; message?: string }
  if (e?.name === 'PasswordException') {
    return e.code === PasswordResponses.INCORRECT_PASSWORD
      ? { kind: 'password-wrong' }
      : { kind: 'password-required' }
  }
  if (e?.name === 'InvalidPDFException' || e?.name === 'UnexpectedResponseException') {
    return { kind: 'corrupt', detail: e.message ?? '' }
  }
  return { kind: 'unknown', detail: e?.message ?? String(err) }
}

/** Abre un PDF sin lanzar. Al no asignar `onPassword`, pdf.js rechaza con
 *  PasswordException en vez de quedarse esperando: así la UI puede pedir
 *  la contraseña y reintentar. */
export async function loadPdf(bytes: Uint8Array, password?: string): Promise<LoadResult> {
  // Copia obligatoria: pdf.js transfiere el buffer al worker y lo deja
  // detached, así que sin ella el reintento tras contraseña fallida moriría.
  const task = getDocument({ data: new Uint8Array(bytes), password, ...ASSETS })
  try {
    return { ok: true, doc: await task.promise }
  } catch (err) {
    void task.destroy()
    return { ok: false, error: toPdfError(err) }
  }
}

export interface PdfSummary {
  pageCount: number
  title: string | null
  author: string | null
  subject: string | null
  producer: string | null
  createdAt: number | null
}

interface InfoDict {
  Title?: string
  Author?: string
  Subject?: string
  Producer?: string
  CreationDate?: string
}

const clean = (v: unknown): string | null => {
  const s = typeof v === 'string' ? v.trim() : ''
  return s.length > 0 ? s : null
}

export async function readSummary(doc: PDFDocumentProxy): Promise<PdfSummary> {
  let info: InfoDict = {}
  try {
    info = ((await doc.getMetadata()).info ?? {}) as InfoDict
  } catch {
    // Metadata rota no debe impedir abrir el documento.
  }
  const created = info.CreationDate ? PDFDateString.toDateObject(info.CreationDate) : null
  return {
    pageCount: doc.numPages,
    title: clean(info.Title),
    author: clean(info.Author),
    subject: clean(info.Subject),
    producer: clean(info.Producer),
    createdAt: created ? created.getTime() : null,
  }
}

export interface PageSize {
  width: number
  height: number
}

/** Medidas de la página a escala 1. Con ellas se reserva el hueco de cada
 *  página antes de renderizarla y se calculan los ajustes a ancho y a página. */
export function pageSize(page: PDFPageProxy): PageSize {
  const { width, height } = page.getViewport({ scale: 1 })
  return { width, height }
}

export interface Cover {
  dataUrl: string
  aspect: number
}

/** Una página como dataURL. WebP si el navegador sabe codificarlo (≈40 % del
 *  peso), JPEG si no. Lo usan la portada de la biblioteca y las miniaturas. */
export async function renderPageImage(
  doc: PDFDocumentProxy,
  pageNumber: number,
  targetWidth: number,
): Promise<Cover | null> {
  let canvas: HTMLCanvasElement | null = null
  try {
    const page = await doc.getPage(pageNumber)
    const unit = page.getViewport({ scale: 1 })
    const viewport = page.getViewport({ scale: Math.min(targetWidth / unit.width, 4) })

    canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.ceil(viewport.width))
    canvas.height = Math.max(1, Math.ceil(viewport.height))

    await page.render({ canvas, viewport, intent: 'display', background: '#FFFFFF' }).promise
    page.cleanup()

    let dataUrl = canvas.toDataURL('image/webp', 0.82)
    if (!dataUrl.startsWith('data:image/webp')) dataUrl = canvas.toDataURL('image/jpeg', 0.85)

    return { dataUrl, aspect: unit.width / unit.height }
  } catch {
    return null
  } finally {
    // Safari no libera el backing store hasta que el canvas mide 0.
    if (canvas) {
      canvas.width = 0
      canvas.height = 0
    }
  }
}

/** Portada de la página 1 como dataURL. */
export const renderCover = (doc: PDFDocumentProxy, targetWidth = 440): Promise<Cover | null> =>
  renderPageImage(doc, 1, targetWidth)

/** ¿Tiene capa de texto? Muestrea las primeras páginas: un escaneo cuya
 *  portada esté vacía pero cuyo cuerpo traiga OCR no debe marcarse como
 *  escaneado. null = no se pudo determinar. */
export async function probeTextLayer(doc: PDFDocumentProxy): Promise<boolean | null> {
  const sample = Math.min(doc.numPages, 3)
  try {
    for (let n = 1; n <= sample; n++) {
      const page = await doc.getPage(n)
      const content = await page.getTextContent()
      const chars = content.items.reduce(
        (total, item) => total + ('str' in item ? item.str.trim().length : 0),
        0,
      )
      page.cleanup()
      if (chars > 24) return true
    }
    return false
  } catch {
    return null
  }
}

export interface OutlineEntry {
  id: string
  title: string
  /** Nivel de anidamiento, para la sangría del índice. */
  depth: number
  dest: string | unknown[] | null
  bold: boolean
  italic: boolean
}

interface RawOutlineNode {
  title: string
  bold: boolean
  italic: boolean
  dest: string | unknown[] | null
  items?: RawOutlineNode[]
}

/** Índice del documento aplanado con su profundidad: el design lo pinta como
 *  una lista con sangría, no como un árbol plegable. */
export async function readOutline(doc: PDFDocumentProxy): Promise<OutlineEntry[]> {
  let raw: RawOutlineNode[] | null = null
  try {
    raw = (await doc.getOutline()) as RawOutlineNode[] | null
  } catch {
    return []
  }
  if (!raw || raw.length === 0) return []

  const flat: OutlineEntry[] = []
  const walk = (nodes: RawOutlineNode[], depth: number, prefix: string) => {
    nodes.forEach((node, i) => {
      const id = `${prefix}${i}`
      flat.push({
        id,
        title: node.title?.trim() || 'Sin título',
        depth,
        dest: node.dest ?? null,
        bold: Boolean(node.bold),
        italic: Boolean(node.italic),
      })
      if (node.items?.length) walk(node.items, depth + 1, `${id}.`)
    })
  }
  walk(raw, 0, '')
  return flat
}

interface DestRef {
  num: number
  gen: number
}

/** Un destino del índice ya resuelto. `target` es el array entero y no solo la
 *  página: del resto sale la vertical, que es lo que distingue dos secciones
 *  que arrancan en la misma hoja. Lo interpreta `destinationTop`. */
export interface ResolvedDest {
  page: number
  target: readonly unknown[]
}

/** Destino de una entrada del índice, o `null` cuando está roto, que en PDFs
 *  antiguos pasa más de lo que parece. */
export async function resolveDestination(
  doc: PDFDocumentProxy,
  dest: string | unknown[] | null,
): Promise<ResolvedDest | null> {
  if (dest === null) return null
  try {
    const target = typeof dest === 'string' ? await doc.getDestination(dest) : dest
    if (!target) return null
    const ref = target[0]
    if (ref === undefined || ref === null) return null
    // Un destino explícito guarda el índice de página; uno indirecto, la referencia.
    if (typeof ref === 'number') return { page: ref + 1, target }
    if (typeof ref === 'object' && 'num' in (ref as DestRef)) {
      return { page: (await doc.getPageIndex(ref as DestRef)) + 1, target }
    }
    return null
  } catch {
    return null
  }
}

/** Página (1-based) a la que apunta una entrada del índice. */
export async function destinationPage(
  doc: PDFDocumentProxy,
  dest: string | unknown[] | null,
): Promise<number | null> {
  return (await resolveDestination(doc, dest))?.page ?? null
}
