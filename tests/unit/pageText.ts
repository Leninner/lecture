import type { PageText } from '../../src/lib/pageText'
import { fold } from '../../src/lib/search'

/** Un item de la capa de texto: la cadena y, si cierra renglón, el `\n` que
 *  `hasEOL` añade al texto de la página pero no al DOM. */
export type Item = string | [text: string, hasEOL: true]

/** Reconstruye lo que `getPageText` deja para una página, con las mismas reglas
 *  que `build()`: un item por `str` —vacíos incluidos—, el `\n` de `hasEOL`
 *  fuera de `lengths`, y `folded` de la misma longitud que `text`.
 *
 *  `content` no lo mira ninguna de las funciones que se prueban aquí: es lo que
 *  `TextLayer` le pasa a pdf.js, y eso lo cubre el E2E. */
export function pageText(items: readonly Item[]): PageText {
  const starts: number[] = []
  const lengths: number[] = []
  let text = ''

  for (const item of items) {
    const str = typeof item === 'string' ? item : item[0]
    const eol = typeof item === 'string' ? false : item[1]
    starts.push(text.length)
    lengths.push(str.length)
    text += str
    if (eol) text += '\n'
  }

  const content = { items: [], styles: {}, lang: null } as unknown as PageText['content']
  return { content, text, folded: fold(text), starts, lengths }
}
