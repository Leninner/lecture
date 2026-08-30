import { create } from 'zustand'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { db, type DocumentRecord, updateDocument } from '../lib/db'
import { getPageText } from '../lib/pageText'
import {
  describeError,
  destinationPage,
  loadPdf,
  type OutlineEntry,
  type PageSize,
  pageSize,
  readOutline,
} from '../lib/pdf'
import { fold, findMatches } from '../lib/search'
import { nominalInsets, TURN_MS } from '../features/reader/chrome'
import { GAP } from '../features/reader/layout'

export type ReaderStatus = 'loading' | 'password' | 'ready' | 'missing' | 'error'
export type FitMode = 'width' | 'page' | 'custom'
export type SidebarTab = 'pages' | 'outline'

export interface Match {
  page: number
  start: number
  end: number
}

interface SearchState {
  open: boolean
  query: string
  /** Sigue recorriendo páginas: el contador de la toolbar va subiendo. */
  running: boolean
  matches: Match[]
  /** Índice dentro de `matches`, o -1 si todavía no hay ninguno. */
  current: number
}

/** Saltos de zoom del menú −/+, los mismos que usan los lectores de escritorio. */
const ZOOM_STEPS = [0.25, 0.33, 0.5, 0.67, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4]
const MIN_ZOOM = 0.2
const MAX_ZOOM = 5

const clamp = (value: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value))

const EMPTY_SEARCH: SearchState = {
  open: false,
  query: '',
  running: false,
  matches: [],
  current: -1,
}

interface ReaderStore {
  docId: string | null
  status: ReaderStatus
  message: string | null
  /** La contraseña anterior no valía: lo dice el campo, no un cartel aparte. */
  passwordRetry: boolean
  doc: DocumentRecord | null
  pdf: PDFDocumentProxy | null
  pageCount: number
  /** Medidas a escala 1. `null` mientras no se conocen: se usa `baseSize`. */
  sizes: (PageSize | null)[]
  baseSize: PageSize | null
  outline: OutlineEntry[] | null

  page: number
  fit: FitMode
  scale: number
  /** Hueco útil para una página, ya descontados los márgenes del lienzo. */
  space: { width: number; height: number } | null
  sidebar: boolean
  /** Barras a la vista. En móvil se esconden al bajar y vuelven al subir; en
   *  escritorio nadie las toca nunca. */
  chrome: boolean
  /** Alto de las barras superpuestas de móvil. Se mide en vez de escribirse a
   *  mano: el dock lleva `env(safe-area-inset-bottom)` dentro y en un teléfono
   *  con indicador de inicio son 34 px más de los que dice la clase. */
  insets: { top: number; bottom: number }
  tab: SidebarTab
  /** Petición de desplazamiento pendiente; el `nonce` deja repetir destino.
   *  `smooth` solo lo pide el toque lateral de móvil: pasar página con el dedo
   *  quiere ver el papel moverse, mientras que saltar desde el índice o desde
   *  la búsqueda quiere estar ya ahí. */
  scrollTo: { page: number; nonce: number; smooth: boolean } | null
  saving: boolean
  search: SearchState

  open: (docId: string) => Promise<void>
  unlock: (password: string) => Promise<void>
  close: () => void
  /** Páginas por hueco: en doble página una hoja dispone de media anchura. */
  perSlot: 1 | 2
  setSpace: (width: number, height: number, perSlot: 1 | 2) => void
  setFit: (fit: FitMode) => void
  zoomBy: (direction: 1 | -1) => void
  setVisiblePage: (page: number) => void
  notePageSize: (page: number, size: PageSize) => void
  goToPage: (page: number, smooth?: boolean) => void
  /** Avanza o retrocede un hueco: en doble página, un pliego entero. */
  stepSlot: (direction: 1 | -1, smooth?: boolean) => void
  goToOutline: (entry: OutlineEntry) => Promise<void>
  toggleSidebar: (open?: boolean) => void
  setChrome: (shown: boolean) => void
  setInsets: (top: number, bottom: number) => void
  setTab: (tab: SidebarTab) => void
  openSearch: (open: boolean) => void
  setQuery: (query: string) => void
  runQuery: () => void
  stepMatch: (direction: 1 | -1) => void
}

/** Escala efectiva para un modo de ajuste. La referencia es siempre la primera
 *  página: tomar la actual haría que el zoom bailase al pasar por una página
 *  apaisada suelta, y el salto se nota más que el desajuste. */
function fitScale(
  fit: FitMode,
  base: PageSize | null,
  space: ReaderStore['space'],
  perSlot: 1 | 2,
): number | null {
  if (fit === 'custom' || !base || !space || base.width <= 0 || base.height <= 0) return null
  if (space.width <= 0 || space.height <= 0) return null
  // Con dos hojas por hueco cada una dispone de la mitad, menos el aire entre ellas.
  const avail = perSlot === 2 ? (space.width - GAP) / 2 : space.width
  if (avail <= 0) return null
  const byWidth = avail / base.width
  if (fit === 'width') return clamp(byWidth)
  return clamp(Math.min(byWidth, space.height / base.height))
}

// Fuera del estado: son detalles de ejecución, no cosas que pinte React.
let openToken = 0
let sizeToken = 0
let searchToken = 0
let saveTimer = 0
let pending: { docId: string; lastPage: number; progress: number } | null = null

async function flushSave(): Promise<void> {
  window.clearTimeout(saveTimer)
  const job = pending
  pending = null
  if (!job) return
  await updateDocument(job.docId, { lastPage: job.lastPage, progress: job.progress })
  if (!pending) useReader.setState({ saving: false })
}

/** Página a la que se está yendo mientras dura la animación de un toque
 *  lateral. Vive fuera del estado, como los demás testigos: no lo pinta nadie.
 *
 *  Mientras esté puesta, las páginas por las que el scroll pasa de camino no
 *  cuentan. Sin ella dos toques seguidos se pisan: el segundo saldría de la
 *  página de partida —que a media animación es la que todavía se ve— y volvería
 *  a pedir la misma. Se suelta sola con un plazo porque la animación puede no
 *  llegar nunca a su destino: basta con agarrar el papel a mitad de camino. */
let heading: number | null = null
let headingTimer = 0
/** Algo más de lo que dura la animación, que ahora es nuestra y por tanto se
 *  sabe. Cuando el plazo era un número al aire y la animación la ponía el
 *  navegador, un aparato lento la estiraba por encima y el testigo se soltaba
 *  con el papel todavía en camino: a partir de ahí el lector se creía una hoja
 *  donde no estaba, y el toque siguiente saltaba dos. */
const HEADING_MS = TURN_MS + 180

/** La posición se guarda con retardo: pasar diez páginas seguidas no debe
 *  escribir diez veces en IndexedDB. */
function scheduleSave(docId: string, lastPage: number, pageCount: number): void {
  pending = { docId, lastPage, progress: pageCount > 0 ? lastPage / pageCount : 0 }
  useReader.setState({ saving: true })
  window.clearTimeout(saveTimer)
  saveTimer = window.setTimeout(() => void flushSave(), 700)
}

/** Rellena las medidas del resto de páginas en tandas. Hacerlo de golpe en un
 *  documento largo bloquea el worker justo cuando toca pintar la primera página. */
async function loadSizes(pdf: PDFDocumentProxy, token: number): Promise<void> {
  const total = pdf.numPages
  let batch = new Map<number, PageSize>()

  for (let n = 2; n <= total; n++) {
    if (token !== sizeToken) return
    try {
      batch.set(n - 1, pageSize(await pdf.getPage(n)))
    } catch {
      // Una página ilegible no puede tumbar la maquetación del resto.
    }
    if (batch.size >= 16 || n === total) {
      if (token !== sizeToken) return
      const merged = [...useReader.getState().sizes]
      for (const [index, size] of batch) merged[index] = size
      useReader.setState({ sizes: merged })
      batch = new Map()
      await new Promise((resolve) => setTimeout(resolve, 0))
    }
  }
}

async function runSearch(pdf: PDFDocumentProxy, pageCount: number, query: string): Promise<void> {
  const token = ++searchToken
  const needle = fold(query)

  if (needle.trim().length === 0) {
    useReader.setState((s) => ({
      search: { ...s.search, running: false, matches: [], current: -1 },
    }))
    return
  }

  useReader.setState((s) => ({
    search: { ...s.search, running: true, matches: [], current: -1 },
  }))

  const found: Match[] = []
  // Se empieza por la página en pantalla y se da la vuelta: el primer
  // resultado cae cerca de donde está leyendo el usuario, no en la página 1.
  const from = useReader.getState().page
  const order = Array.from({ length: pageCount }, (_, i) => ((from - 1 + i) % pageCount) + 1)

  for (const n of order) {
    if (token !== searchToken) return
    try {
      const { folded } = await getPageText(pdf, n)
      for (const at of findMatches(folded, needle)) {
        found.push({ page: n, start: at, end: at + needle.length })
      }
    } catch {
      // Página sin texto extraíble: se ignora y se sigue buscando.
    }
    if (token !== searchToken) return

    const state = useReader.getState()
    const first = state.search.current === -1 && found.length > 0
    useReader.setState({
      search: {
        ...state.search,
        running: n !== order[order.length - 1],
        matches: [...found],
        current: first ? 0 : state.search.current,
      },
    })
    if (first) useReader.getState().goToPage(found[0]!.page)
  }
}

// Cerrar la pestaña a media lectura no debe perder la posición: lo que
// estuviera esperando al debounce se escribe aquí.
window.addEventListener('pagehide', () => void flushSave())

export const useReader = create<ReaderStore>()((set, get) => ({
  docId: null,
  status: 'loading',
  message: null,
  passwordRetry: false,
  doc: null,
  pdf: null,
  pageCount: 0,
  sizes: [],
  baseSize: null,
  outline: null,

  page: 1,
  fit: 'width',
  scale: 1,
  space: null,
  perSlot: 1,
  // En móvil el panel es un cajón sobre la página: abrirlo de entrada taparía
  // el documento antes de que se vea.
  sidebar: window.innerWidth >= 768,
  chrome: true,
  insets: nominalInsets(),
  tab: 'pages',
  scrollTo: null,
  saving: false,
  search: EMPTY_SEARCH,

  open: async (docId) => {
    // Cerrar primero: `close` invalida los testigos, así que el de esta
    // apertura tiene que pedirse después o nacería ya caducado.
    get().close()
    const token = ++openToken
    set({ docId, status: 'loading', message: null, passwordRetry: false })

    const record = await db.documents.get(docId)
    if (token !== openToken) return
    if (!record || record.deleted) {
      set({ status: 'missing', message: 'Ese documento ya no está en la biblioteca.' })
      return
    }

    set({
      doc: record,
      pageCount: record.pageCount,
      page: Math.min(Math.max(1, record.lastPage), Math.max(1, record.pageCount)),
      sizes: Array.from({ length: record.pageCount }, () => null),
    })

    const bytes = new Uint8Array(await record.blob.arrayBuffer())
    if (token !== openToken) return
    // Los bytes viven aquí y no en el estado: pdf.js se queda con su copia y
    // el reintento con contraseña necesita el original intacto.
    bytesByDoc.set(docId, bytes)
    await start(docId, token)
  },

  unlock: async (password) => {
    const { docId } = get()
    if (!docId) return
    set({ status: 'loading' })
    await start(docId, openToken, password)
  },

  close: () => {
    openToken++
    sizeToken++
    searchToken++
    const { pdf, docId } = get()
    if (pdf) void pdf.loadingTask.destroy()
    if (docId) bytesByDoc.delete(docId)
    window.clearTimeout(headingTimer)
    heading = null
    void flushSave()
    set({
      docId: null,
      status: 'loading',
      message: null,
      passwordRetry: false,
      doc: null,
      pdf: null,
      pageCount: 0,
      sizes: [],
      baseSize: null,
      outline: null,
      page: 1,
      scrollTo: null,
      search: EMPTY_SEARCH,
      // Los insets no: se miden de las barras, que siguen ahí. Ponerlos a cero
      // al cambiar de documento haría saltar el papel hasta la siguiente medida.
      chrome: true,
    })
  },

  setSpace: (width, height, perSlot) => {
    const space = { width, height }
    const next = fitScale(get().fit, get().baseSize, space, perSlot)
    set(next === null ? { space, perSlot } : { space, perSlot, scale: next })
  },

  setFit: (fit) => {
    const next = fitScale(fit, get().baseSize, get().space, get().perSlot)
    set(next === null ? { fit } : { fit, scale: next })
  },

  zoomBy: (direction) => {
    const current = get().scale
    const step =
      direction > 0
        ? (ZOOM_STEPS.find((z) => z > current + 0.001) ?? MAX_ZOOM)
        : ([...ZOOM_STEPS].reverse().find((z) => z < current - 0.001) ?? MIN_ZOOM)
    set({ scale: clamp(step), fit: 'custom' })
  },

  setVisiblePage: (page) => {
    // Yendo a un sitio manda el destino, no lo que se ve por el camino.
    if (heading !== null) return
    const { pageCount, docId } = get()
    const clamped = Math.min(Math.max(1, page), Math.max(1, pageCount))
    if (clamped === get().page) return
    set({ page: clamped })
    if (docId) scheduleSave(docId, clamped, pageCount)
  },

  notePageSize: (page, size) => {
    // Al pintar una página se conoce su medida real; si no coincide con la
    // que se supuso, la maquetación se corrige sola.
    const current = get().sizes[page - 1]
    if (current && current.width === size.width && current.height === size.height) return
    const sizes = [...get().sizes]
    sizes[page - 1] = size
    set({ sizes })
  },

  goToPage: (page, smooth = false) => {
    const { pageCount } = get()
    const clamped = Math.min(Math.max(1, page), Math.max(1, pageCount))
    window.clearTimeout(headingTimer)
    heading = smooth ? clamped : null
    if (smooth) {
      headingTimer = window.setTimeout(() => {
        heading = null
      }, HEADING_MS)
    }
    set((s) => ({
      page: clamped,
      scrollTo: { page: clamped, nonce: (s.scrollTo?.nonce ?? 0) + 1, smooth },
    }))
    const { docId } = get()
    if (docId) scheduleSave(docId, clamped, pageCount)
  },

  stepSlot: (direction, smooth = false) => {
    // Se sale del destino en vuelo si lo hay, no de lo que se ve: a media
    // animación lo que se ve es todavía la hoja de partida, y dos toques
    // seguidos se pisarían —el segundo volvería a pedir la hoja que ya viene
    // de camino—. `perSlot` es lo que separa media cara de un pliego entero.
    get().goToPage((heading ?? get().page) + direction * get().perSlot, smooth)
  },

  goToOutline: async (entry) => {
    const { pdf } = get()
    if (!pdf) return
    const page = await destinationPage(pdf, entry.dest)
    if (page !== null) get().goToPage(page)
  },

  toggleSidebar: (open) => set((s) => ({ sidebar: open ?? !s.sidebar })),
  setChrome: (chrome) => set((s) => (s.chrome === chrome ? s : { chrome })),
  setInsets: (top, bottom) =>
    set((s) => (s.insets.top === top && s.insets.bottom === bottom ? s : { insets: { top, bottom } })),
  setTab: (tab) => set({ tab }),

  openSearch: (open) => {
    if (open) {
      set((s) => ({ search: { ...s.search, open: true } }))
      return
    }
    searchToken++
    set({ search: EMPTY_SEARCH })
  },

  // Escribir es inmediato; recorrer el documento va con retardo desde el campo.
  setQuery: (query) => set((s) => ({ search: { ...s.search, query } })),

  runQuery: () => {
    const { pdf, pageCount, search } = get()
    if (pdf) void runSearch(pdf, pageCount, search.query)
  },

  stepMatch: (direction) => {
    const { matches, current } = get().search
    if (matches.length === 0) return
    const next = (current + direction + matches.length) % matches.length
    set((s) => ({ search: { ...s.search, current: next } }))
    get().goToPage(matches[next]!.page)
  },
}))

const bytesByDoc = new Map<string, Uint8Array>()

/** Abre el PDF ya leído en memoria y deja el lector listo (o pidiendo clave). */
async function start(docId: string, token: number, password?: string): Promise<void> {
  const bytes = bytesByDoc.get(docId)
  if (!bytes) return

  const result = await loadPdf(bytes, password)
  if (token !== openToken) {
    if (result.ok) void result.doc.loadingTask.destroy()
    return
  }

  if (!result.ok) {
    const { error } = result
    if (error.kind === 'password-required' || error.kind === 'password-wrong') {
      useReader.setState({ status: 'password', passwordRetry: error.kind === 'password-wrong' })
      return
    }
    useReader.setState({ status: 'error', message: describeError(error) })
    return
  }

  const pdf = result.doc
  const first = await pdf.getPage(1)
  if (token !== openToken) {
    void pdf.loadingTask.destroy()
    return
  }

  const base = pageSize(first)
  const state = useReader.getState()
  const sizes = Array.from({ length: pdf.numPages }, (_, i) => (i === 0 ? base : null))
  const scale = fitScale(state.fit, base, state.space, state.perSlot)

  useReader.setState({
    status: 'ready',
    passwordRetry: false,
    pdf,
    pageCount: pdf.numPages,
    baseSize: base,
    sizes,
    scale: scale ?? state.scale,
    scrollTo: { page: state.page, nonce: (state.scrollTo?.nonce ?? 0) + 1, smooth: false },
  })

  // Abrir cuenta como leer: la biblioteca ordena por esto.
  void updateDocument(docId, { openedAt: Date.now() })

  void loadSizes(pdf, ++sizeToken)
  void readOutline(pdf).then((outline) => {
    if (token === openToken) useReader.setState({ outline })
  })
}
