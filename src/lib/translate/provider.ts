import type { LangCode } from './languages'
import { myMemoryProvider } from './mymemory'
import { nativeAvailable, nativeProvider } from './native'

export type ProviderId = 'native' | 'mymemory'

export type FailureKind =
  /** No hay red y no estaba en caché. */
  | 'offline'
  /** Se acabó lo de hoy. */
  | 'quota'
  /** La selección pasa del tope. */
  | 'too-long'
  /** Ese par de idiomas no. */
  | 'unsupported'
  /** Cualquier otra cosa. */
  | 'failed'

/** `erasableSyntaxOnly` no admite propiedades de parámetro, así que `kind` se
 *  asigna a mano. */
export class TranslationError extends Error {
  readonly kind: FailureKind

  constructor(kind: FailureKind) {
    super(kind)
    this.name = 'TranslationError'
    this.kind = kind
  }
}

export interface TranslationProvider {
  id: ProviderId
  translate(text: string, from: LangCode, to: LangCode, signal: AbortSignal): Promise<string>
}

/** Tope de selección. No es una cifra técnica sino de cortesía: con 5000
 *  caracteres al día, tres selecciones largas agotan la jornada. */
export const MAX_CHARS = 1500

// Preguntar por la disponibilidad es asíncrono y se haría en cada selección.
const chosen = new Map<string, TranslationProvider>()

/** La nativa primero: donde existe es gratis, ilimitada, instantánea y no manda
 *  el texto a ninguna parte. */
export async function pickProvider(from: LangCode, to: LangCode): Promise<TranslationProvider> {
  const pair = `${from}|${to}`
  const cached = chosen.get(pair)
  if (cached) return cached

  const provider = (await nativeAvailable(from, to)) ? nativeProvider : myMemoryProvider
  chosen.set(pair, provider)
  return provider
}

/** Degrada el par a la vía de red y deja de preguntar por la nativa en toda la
 *  sesión. Se llama cuando la nativa, habiendo dicho que sí, se cae al usarla:
 *  volver a intentarlo con ella es repetir la misma espera y el mismo fallo. */
export function demoteToFallback(from: LangCode, to: LangCode): TranslationProvider {
  chosen.set(`${from}|${to}`, myMemoryProvider)
  return myMemoryProvider
}
