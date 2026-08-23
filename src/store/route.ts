import { create } from 'zustand'

export type Route =
  | { name: 'library' }
  | { name: 'reader'; docId: string }
  | { name: 'settings' }

/** Rutas en el hash y no en el path: la PWA se sirve desde cualquier
 *  subdirectorio y funciona abierta desde disco, sin reescrituras de servidor. */
const READER = /^#\/leer\/([^/?#]+)$/

export const readerHref = (docId: string): string => `#/leer/${encodeURIComponent(docId)}`
export const SETTINGS_HREF = '#/ajustes'

function parse(hash: string): Route {
  if (hash === SETTINGS_HREF) return { name: 'settings' }
  const match = READER.exec(hash)
  if (!match) return { name: 'library' }
  return { name: 'reader', docId: decodeURIComponent(match[1]!) }
}

interface RouteStore {
  route: Route
  go: (route: Route) => void
  back: () => void
}

export const useRoute = create<RouteStore>()((set) => ({
  route: parse(window.location.hash),
  go: (route) => {
    const hash =
      route.name === 'reader'
        ? readerHref(route.docId)
        : route.name === 'settings'
          ? SETTINGS_HREF
          : ''
    // Cambiar el hash dispara `hashchange`, que ya sincroniza el estado.
    if (hash) window.location.hash = hash
    else window.history.pushState(null, '', window.location.pathname + window.location.search)
    set({ route })
  },
  back: () => window.history.back(),
}))

window.addEventListener('hashchange', () => {
  useRoute.setState({ route: parse(window.location.hash) })
})

// pushState no dispara `popstate`, pero el botón de atrás del navegador sí.
window.addEventListener('popstate', () => {
  useRoute.setState({ route: parse(window.location.hash) })
})
