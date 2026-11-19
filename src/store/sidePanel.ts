import { create } from 'zustand'

const KEY = 'lecture-xi.side-panel'

/** Qué secciones del panel derecho están desplegadas. Se recuerda por
 *  dispositivo: es costumbre de quien lee, no del documento. */
interface SidePanel {
  notesOpen: boolean
  signsOpen: boolean
  toggleNotes: () => void
  toggleSigns: () => void
}

function read(): Pick<SidePanel, 'notesOpen' | 'signsOpen'> {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown>
    // La chuleta de señas guardaba su estado aparte; se respeta al migrar.
    const legacySigns = localStorage.getItem('lecture-xi.signs-help')
    return {
      notesOpen: raw.notesOpen !== false,
      signsOpen: typeof raw.signsOpen === 'boolean' ? raw.signsOpen : legacySigns !== '0',
    }
  } catch {
    return { notesOpen: true, signsOpen: true }
  }
}

export const useSidePanel = create<SidePanel>()((set, get) => {
  const save = () => {
    try {
      const { notesOpen, signsOpen } = get()
      localStorage.setItem(KEY, JSON.stringify({ notesOpen, signsOpen }))
    } catch {
      // Storage bloqueado: vale para esta sesión.
    }
  }
  return {
    ...read(),
    toggleNotes: () => {
      set((s) => ({ notesOpen: !s.notesOpen }))
      save()
    },
    toggleSigns: () => {
      set((s) => ({ signsOpen: !s.signsOpen }))
      save()
    },
  }
})
