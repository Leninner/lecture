/** Un carácter plegado: minúscula y sin diacríticos, pero *siempre* uno.
 *  Si al plegar creciera (la «İ» turca baja a dos), se deja el original: la
 *  longitud tiene que cuadrar para que los offsets sigan valiendo. */
function foldChar(ch: string): string {
  if (/\s/.test(ch)) return ' '
  const decomposed = ch.normalize('NFD')
  const stem = decomposed.length > 0 ? decomposed[0]! : ch
  const lower = stem.toLowerCase()
  return lower.length === 1 ? lower : stem
}

/** Pliega manteniendo la correspondencia 1:1 con la cadena de entrada, así un
 *  offset sobre el texto plegado señala el mismo sitio en el texto real. */
export function fold(text: string): string {
  let out = ''
  for (let i = 0; i < text.length; i++) out += foldChar(text[i]!)
  return out
}

/** Posiciones de `needle` en `haystack`, sin solapes. Ambos ya plegados. */
export function findMatches(haystack: string, needle: string): number[] {
  if (needle.length === 0) return []
  const hits: number[] = []
  let from = 0
  for (;;) {
    const at = haystack.indexOf(needle, from)
    if (at === -1) return hits
    hits.push(at)
    from = at + needle.length
  }
}
