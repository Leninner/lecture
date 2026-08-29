import { readCache, writeCache } from './cache'
import type { LangCode } from './languages'
import {
  demoteToFallback,
  MAX_CHARS,
  pickProvider,
  TranslationError,
  type TranslationProvider,
} from './provider'

export { LANGUAGES, type LangCode, isLangCode, labelOf } from './languages'
export { MAX_CHARS, TranslationError, type FailureKind } from './provider'

/** La nativa se cae sola: `Translator.create()` baja el modelo on-device al
 *  vuelo y puede no conseguirlo. Ahí acababa el camino —y como el proveedor se
 *  memoriza por par, acababa también el de todos los reintentos: el mismo «No
 *  se pudo traducir» hasta recargar—. Ahora el par se degrada a la vía de red,
 *  que sigue estando. Solo la nativa tiene repesca: por debajo de MyMemory no
 *  hay nadie a quien preguntar. */
async function withFallback(
  provider: TranslationProvider,
  text: string,
  from: LangCode,
  to: LangCode,
  signal: AbortSignal,
): Promise<string> {
  try {
    return await provider.translate(text, from, to, signal)
  } catch (error) {
    if (provider.id !== 'native' || signal.aborted) throw error
    return await demoteToFallback(from, to).translate(text, from, to, signal)
  }
}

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
  const result = await withFallback(provider, trimmed, from, to, signal)
  await writeCache(trimmed, from, to, result)
  return result
}
