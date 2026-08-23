import { create } from 'zustand'

export interface Command {
  id: string
  label: string
  group: string
  /** Atajo o dato que va en gris a la derecha. */
  hint?: string
  run: () => void
}

/** Se recalcula con la consulta porque algunos comandos dependen de ella
 *  —«Ir a la página 84» solo existe si se ha escrito un número—. */
export type CommandSource = (query: string) => Command[]

interface PaletteStore {
  open: boolean
  /** Comandos que aporta la pantalla actual. El lector los entrega al montarse
   *  en vez de que la paleta los importe: si la paleta tocara el store del
   *  lector, el shell arrastraría pdf.js entero y dejaría de abrir al instante. */
  source: CommandSource | null
  toggle: (open?: boolean) => void
  provide: (source: CommandSource | null) => void
}

export const usePalette = create<PaletteStore>()((set, get) => ({
  open: false,
  source: null,
  toggle: (open) => set({ open: open ?? !get().open }),
  provide: (source) => set({ source }),
}))
