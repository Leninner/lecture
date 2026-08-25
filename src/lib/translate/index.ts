import { readCache, writeCache } from './cache'
import type { LangCode } from './languages'
import { MAX_CHARS, pickProvider, TranslationError } from './provider'

export { LANGUAGES, type LangCode, isLangCode, labelOf } from './languages'
export { MAX_CHARS, TranslationError, type FailureKind } from './provider'

/** El orden importa: la caché se mira **antes** de elegir proveedor. Un acierto
 *  no debe preguntarle a nadie si está disponible ni tocar la red.
 *
 *  No se consulta `navigator.onLine`: miente en cuanto hay un portal cautivo, y
 *  un `fetch` que no sale ya se traduce a `offline` en el adaptador. Un camino
 *  en vez de dos. */
export async function translate(
  text: string,
  from: LangCode,
  to: LangCode,
  signal: AbortSignal,
): Promise<string> {
  const trimmed = text.trim()
  if (trimmed === '') return ''
  if (trimmed.length > MAX_CHARS) throw new TranslationError('too-long')

  const hit = await readCache(trimmed, from, to)
  if (hit !== null) return hit

  const provider = await pickProvider(from, to)
  const result = await provider.translate(trimmed, from, to, signal)
  await writeCache(trimmed, from, to, result)
  return result
}
