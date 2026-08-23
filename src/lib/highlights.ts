export const HIGHLIGHTS = [
  { id: 'yellow', label: 'Amarillo', varName: '--hl-1', shortcut: '1' },
  { id: 'green', label: 'Verde', varName: '--hl-2', shortcut: '2' },
  { id: 'blue', label: 'Azul', varName: '--hl-3', shortcut: '3' },
  { id: 'pink', label: 'Rosa', varName: '--hl-4', shortcut: '4' },
  { id: 'purple', label: 'Violeta', varName: '--hl-5', shortcut: '5' },
] as const

export type HighlightId = (typeof HIGHLIGHTS)[number]['id']

export const DEFAULT_HIGHLIGHT: HighlightId = 'yellow'

const slot = (id: HighlightId): number => HIGHLIGHTS.findIndex((h) => h.id === id) + 1

/** Color para el papel. Vive en CSS para que el tema oscuro lo convierta en
 *  velo translúcido sin tocar los datos guardados. */
export const highlightVar = (id: HighlightId): string => `var(--hl-${slot(id)})`

/** Color para la UI: los puntos del popover y las barritas del panel no van
 *  sobre la hoja, así que se pintan enteros en los dos temas. */
export const highlightDot = (id: HighlightId): string => `var(--dot-${slot(id)})`
