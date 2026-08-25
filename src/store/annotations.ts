import { create } from 'zustand'
import {
  type AnnotationRecord,
  createAnnotation,
  type NormRect,
  softDeleteAnnotation,
  updateAnnotation,
} from '../lib/db'
import { DEFAULT_HIGHLIGHT, type HighlightId } from '../lib/highlights'
import type { PageSelection } from '../lib/anchor'
import { useReader } from './reader'

/** Lo que el popover está a punto de guardar (o de cambiar). La caja va en
 *  coordenadas de pantalla: el popover es `fixed` porque `.textLayer` recorta. */
export type Draft =
  | { kind: 'text'; slices: PageSelection[]; box: DOMRect }
  | { kind: 'area'; page: number; rect: NormRect; box: DOMRect }
  | { kind: 'edit'; id: string; color: HighlightId; quote: string | null; box: DOMRect }

interface AnnotationsStore {
  panel: boolean
  /** El panel se abre solo una vez por documento, y solo si ya había algo. */
  primed: boolean
  draft: Draft | null
  /** Anotación resaltada en la página y en el panel. */
  selected: string | null
  /** Anotación con el editor de nota abierto. */
  editing: string | null
  /** Último color usado: el que aplica ✎ y el que sale marcado en el popover. */
  color: HighlightId
  query: string
  /** Filtro por color; vacío significa «todos». */
  colors: HighlightId[]
  savingNote: boolean
  /** Se ha copiado una cita hace un momento: el botón ⧉ lo confirma. */
  copied: boolean
  /** El popover está enseñando la traducción en vez de sus herramientas. Vive
   *  aquí y no en el componente porque los atajos `1`–`5` tienen que callarse
   *  mientras se lee una traducción, igual que se callan con la paleta. */
  translating: boolean

  togglePanel: (open?: boolean) => void
  prime: (hasAny: boolean) => void
  openDraft: (draft: Draft) => void
  closeDraft: () => void
  setTranslating: (translating: boolean) => void
  apply: (color: HighlightId) => Promise<void>
  addNote: () => Promise<void>
  copyQuote: () => Promise<void>
  select: (id: string | null) => void
  recolor: (id: string, color: HighlightId) => Promise<void>
  edit: (id: string | null) => void
  remove: (id: string) => Promise<void>
  setNote: (id: string, note: string) => void
  setQuery: (query: string) => void
  toggleColor: (color: HighlightId) => void
  clearFilter: () => void
  reset: () => void
}

// Fuera del estado, como los testigos del lector: son detalles de ejecución.
let noteTimer = 0
let pendingNote: { id: string; note: string } | null = null
let copyTimer = 0

async function flushNote(): Promise<void> {
  window.clearTimeout(noteTimer)
  const job = pendingNote
  pendingNote = null
  if (!job) return
  await updateAnnotation(job.id, { note: job.note.trim() === '' ? null : job.note })
  if (!pendingNote) useAnnotations.setState({ savingNote: false })
}

// Cerrar la pestaña a media nota no debe perderla.
window.addEventListener('pagehide', () => void flushNote())

async function createFromSlices(
  docId: string,
  slices: readonly PageSelection[],
  color: HighlightId,
): Promise<AnnotationRecord[]> {
  const made: AnnotationRecord[] = []
  for (const slice of slices) {
    made.push(
      await createAnnotation({
        docId,
        page: slice.page,
        color,
        quote: slice.quote,
        prefix: slice.prefix,
        suffix: slice.suffix,
        startOffset: slice.startOffset,
        endOffset: slice.endOffset,
        rects: slice.rects,
        note: null,
        orphaned: false,
      }),
    )
  }
  return made
}

/** Guarda lo que haya en el borrador y devuelve el id sobre el que seguir. */
async function commit(draft: Draft, color: HighlightId, docId: string): Promise<string | null> {
  if (draft.kind === 'edit') {
    await updateAnnotation(draft.id, { color })
    return draft.id
  }
  if (draft.kind === 'area') {
    const record = await createAnnotation({
      docId,
      page: draft.page,
      color,
      quote: null,
      prefix: null,
      suffix: null,
      startOffset: null,
      endOffset: null,
      rects: [draft.rect],
      note: null,
      orphaned: false,
    })
    return record.id
  }
  const made = await createFromSlices(docId, draft.slices, color)
  return made[0]?.id ?? null
}

const quoteOf = (draft: Draft): string =>
  draft.kind === 'text'
    ? draft.slices.map((s) => s.quote).join('\n')
    : draft.kind === 'edit'
      ? (draft.quote ?? '')
      : ''

export const useAnnotations = create<AnnotationsStore>()((set, get) => ({
  panel: false,
  primed: false,
  draft: null,
  selected: null,
  editing: null,
  color: DEFAULT_HIGHLIGHT,
  query: '',
  colors: [],
  savingNote: false,
  copied: false,
  translating: false,

  togglePanel: (open) => set((s) => ({ panel: open ?? !s.panel, primed: true })),

  prime: (hasAny) => {
    if (get().primed) return
    set({ primed: true, panel: hasAny })
  },

  openDraft: (draft) => set({ draft, translating: false }),
  closeDraft: () => set({ draft: null, translating: false }),
  setTranslating: (translating) => set({ translating }),

  // El popover se cierra y la selección se suelta *antes* de escribir: si se
  // hiciera al terminar, subrayar dos frases seguidas deprisa haría que la
  // primera escritura borrase la selección de la segunda.
  apply: async (color) => {
    const { draft } = get()
    set({ color })
    if (!draft) return
    const { docId } = useReader.getState()
    if (!docId) return

    set({ draft: null })
    window.getSelection()?.removeAllRanges()
    set({ selected: await commit(draft, color, docId) })
  },

  addNote: async () => {
    const { draft, color } = get()
    if (!draft) return
    const { docId } = useReader.getState()
    if (!docId) return

    set({ draft: null, panel: true, primed: true })
    window.getSelection()?.removeAllRanges()
    const id = await commit(draft, draft.kind === 'edit' ? draft.color : color, docId)
    set({ selected: id, editing: id })
  },

  copyQuote: async () => {
    const { draft } = get()
    const text = draft ? quoteOf(draft) : ''
    if (!text) return
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      // Sin permiso de portapapeles no hay nada que hacer, y desde luego no
      // hay que tumbar la app por ello.
      return
    }
    set({ copied: true })
    window.clearTimeout(copyTimer)
    copyTimer = window.setTimeout(() => useAnnotations.setState({ copied: false }), 1400)
  },

  select: (id) => set({ selected: id }),

  recolor: async (id, color) => {
    set({ color })
    await updateAnnotation(id, { color })
  },

  edit: (id) => {
    void flushNote()
    set({ editing: id, selected: id ?? get().selected, panel: id ? true : get().panel })
  },

  remove: async (id) => {
    if (pendingNote?.id === id) pendingNote = null
    await softDeleteAnnotation(id)
    set((s) => ({
      selected: s.selected === id ? null : s.selected,
      editing: s.editing === id ? null : s.editing,
    }))
  },

  // Escribir es inmediato; la escritura en IndexedDB va con retardo.
  setNote: (id, note) => {
    pendingNote = { id, note }
    set({ savingNote: true })
    window.clearTimeout(noteTimer)
    noteTimer = window.setTimeout(() => void flushNote(), 600)
  },

  setQuery: (query) => set({ query }),

  toggleColor: (color) =>
    set((s) => ({
      colors: s.colors.includes(color)
        ? s.colors.filter((c) => c !== color)
        : [...s.colors, color],
    })),

  clearFilter: () => set({ query: '', colors: [] }),

  reset: () => {
    void flushNote()
    window.clearTimeout(copyTimer)
    set({
      panel: false,
      primed: false,
      draft: null,
      selected: null,
      editing: null,
      query: '',
      colors: [],
      savingNote: false,
      copied: false,
      translating: false,
    })
  },
}))
