import { create } from 'zustand'
import { isLangCode, type LangCode } from '../lib/translate'

const KEY = 'lecture-xi.translate'

const DEFAULTS: TranslatePrefs = { from: 'en', to: 'es' }

export interface TranslatePrefs {
  /** El idioma en el que está el libro. */
  from: LangCode
  /** El idioma al que se quiere leer. */
  to: LangCode
}

function readStored(): TranslatePrefs {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw === null) return { ...DEFAULTS }
    const value = JSON.parse(raw) as { from?: unknown; to?: unknown }
    return {
      from: isLangCode(value.from) ? value.from : DEFAULTS.from,
      to: isLangCode(value.to) ? value.to : DEFAULTS.to,
    }
  } catch {
    return { ...DEFAULTS }
  }
}

interface TranslationStore extends TranslatePrefs {
  setFrom: (from: LangCode) => void
  setTo: (to: LangCode) => void
}

/** Mismo patrón que el tema y la disposición: `localStorage`, valores
 *  validados al leer y fallo silencioso si el almacenamiento está bloqueado. */
export const useTranslationPrefs = create<TranslationStore>()((set, get) => {
  const persist = (prefs: TranslatePrefs) => {
    try {
      localStorage.setItem(KEY, JSON.stringify(prefs))
    } catch {
      // Storage bloqueado: los idiomas valen para esta sesión y ya.
    }
    set(prefs)
  }

  return {
    ...readStored(),
    setFrom: (from) => persist({ from, to: get().to }),
    setTo: (to) => persist({ from: get().from, to }),
  }
})
