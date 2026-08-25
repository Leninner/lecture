import type { LangCode } from './languages'
import { TranslationError, type TranslationProvider } from './provider'

interface TranslatorInstance {
  translate(text: string): Promise<string>
}

interface TranslatorApi {
  availability(options: { sourceLanguage: string; targetLanguage: string }): Promise<string>
  create(options: { sourceLanguage: string; targetLanguage: string }): Promise<TranslatorInstance>
}

function api(): TranslatorApi | null {
  const value = (globalThis as { Translator?: TranslatorApi }).Translator
  return value && typeof value.availability === 'function' ? value : null
}

/** `downloadable` y `downloading` cuentan como disponible: el paquete de idioma
 *  lo baja el navegador la primera vez y el estado de carga de la tarjeta ya
 *  cubre esa espera. */
export async function nativeAvailable(from: LangCode, to: LangCode): Promise<boolean> {
  const translator = api()
  if (!translator) return false
  try {
    const state = await translator.availability({ sourceLanguage: from, targetLanguage: to })
    return state !== 'unavailable'
  } catch {
    return false
  }
}

// Crear una instancia en cada selección es caro; se reutiliza por par.
const instances = new Map<string, Promise<TranslatorInstance>>()

function instanceFor(translator: TranslatorApi, pair: string, from: LangCode, to: LangCode) {
  const cached = instances.get(pair)
  if (cached) return cached

  const pending = translator
    .create({ sourceLanguage: from, targetLanguage: to })
    .catch((error: unknown) => {
      // Un fallo al crear no debe dejar la promesa rota cacheada para siempre.
      instances.delete(pair)
      throw error
    })
  instances.set(pair, pending)
  return pending
}

export const nativeProvider: TranslationProvider = {
  id: 'native',
  async translate(text, from, to, signal) {
    const translator = api()
    if (!translator) throw new TranslationError('unsupported')

    try {
      const instance = await instanceFor(translator, `${from}|${to}`, from, to)
      if (signal.aborted) throw new DOMException('Abortada', 'AbortError')
      return await instance.translate(text)
    } catch (error) {
      if (signal.aborted) throw error
      throw new TranslationError('failed')
    }
  },
}
