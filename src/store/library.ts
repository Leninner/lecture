import { create } from 'zustand'

/** Los cuatro filtros que se calculan solos, más `col:<id>` para una
 *  colección. Van juntos en un único estado porque son excluyentes: la barra
 *  lateral siempre tiene exactamente una fila activa. */
export type LibraryNav = 'todos' | 'leyendo' | 'favoritos' | 'sinabrir' | `col:${string}`

export type LibraryView = 'grid' | 'list'

const VIEW_KEY = 'lecture-xi.library-view'

const readView = (): LibraryView => {
  try {
    return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'grid'
  } catch {
    return 'grid'
  }
}

interface LibraryStore {
  nav: LibraryNav
  view: LibraryView
  /** Ids de documentos seleccionados, en el orden en que se marcaron. */
  selection: string[]
  setNav: (nav: LibraryNav) => void
  setView: (view: LibraryView) => void
  toggle: (docId: string) => void
  clear: () => void
}

export const useLibrary = create<LibraryStore>()((set) => ({
  nav: 'todos',
  view: readView(),
  selection: [],
  // Cambiar de sección deshace la selección: los botones de la barra flotante
  // hablan de lo que se ve, y arrastrarla a otra lista solo confunde.
  setNav: (nav) => set({ nav, selection: [] }),
  setView: (view) => {
    try {
      localStorage.setItem(VIEW_KEY, view)
    } catch {
      // Modo privado de Safari: la preferencia se pierde al recargar y ya.
    }
    set({ view })
  },
  toggle: (docId) =>
    set((s) => ({
      selection: s.selection.includes(docId)
        ? s.selection.filter((id) => id !== docId)
        : [...s.selection, docId],
    })),
  clear: () => set({ selection: [] }),
}))

/** Id de la colección abierta, o null si la sección es uno de los filtros. */
export const navCollectionId = (nav: LibraryNav): string | null =>
  nav.startsWith('col:') ? nav.slice(4) : null
