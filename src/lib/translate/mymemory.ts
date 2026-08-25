import type { LangCode } from './languages'
import { TranslationError, type TranslationProvider } from './provider'

const ENDPOINT = 'https://api.mymemory.translated.net/get'

/** El tope del parámetro `q` es de 500 **bytes**, no de caracteres: una página
 *  con acentos —o cualquier cosa en CJK— llega antes de lo que parece. */
export const CHUNK_BYTES = 500

const encoder = new TextEncoder()

function bytes(text: string): number {
  return encoder.encode(text).length
}

// De la frontera más grande a la más pequeña: frase, cláusula, palabra.
const ENDERS = ['.!?…', ',;:']
const WORDS = ENDERS.length

/** Partir por `(?<=[.!?…])\s+` sería lo natural, pero el *lookbehind* es un
 *  error de sintaxis en Safari por debajo de 16.4: siendo un literal, no
 *  rompería la traducción sino el bundle entero al parsearlo. Se recorre a
 *  mano, que además deja claro que solo corta si detrás del signo viene un
 *  blanco —así «3.14» o «etc.» pegado no parten nada—. */
function pieces(text: string, level: number): string[] {
  if (level >= WORDS) return text.split(/\s+/).filter((part) => part !== '')

  const enders = ENDERS[level]!
  const out: string[] = []
  let current = ''
  for (let i = 0; i < text.length; i++) {
    current += text[i]!
    if (!enders.includes(text[i]!)) continue
    if (!/\s/.test(text[i + 1] ?? '')) continue
    out.push(current.trim())
    current = ''
  }
  if (current.trim() !== '') out.push(current.trim())
  return out.filter((part) => part !== '')
}

function split(text: string, limit: number, level: number): string[] {
  if (bytes(text) <= limit) return [text]

  // Sin fronteras que queden: es una sola palabra y sale entera aunque se pase.
  // Partirla daría una traducción de basura, y en 500 bytes no hay palabras.
  if (level > WORDS) return [text]

  const parts = pieces(text, level)
  if (parts.length <= 1) return split(text, limit, level + 1)

  const out: string[] = []
  let current = ''
  for (const part of parts) {
    const candidate = current === '' ? part : `${current} ${part}`
    if (bytes(candidate) <= limit) {
      current = candidate
      continue
    }
    if (current !== '') out.push(current)
    current = ''
    if (bytes(part) <= limit) current = part
    else out.push(...split(part, limit, level + 1))
  }
  if (current !== '') out.push(current)
  return out
}

/** Trozos que quepan en `limit` bytes. Se recomponen uniendo con un espacio: la
 *  selección llega con los bordes ya limpios de `sliceForPage`, así que no hay
 *  blancos significativos que preservar. */
export function chunk(text: string, limit: number): string[] {
  const trimmed = text.trim()
  if (trimmed === '') return []
  return split(trimmed, limit, 0)
}

const WARNING = 'MYMEMORY WARNING'

/** **La cuota agotada llega con HTTP 200.** MyMemory mete el aviso en el
 *  cuerpo; mirar solo el status daría por buena una traducción que en realidad
 *  es un mensaje de error. */
export function parseResponse(body: unknown): string {
  if (typeof body !== 'object' || body === null) throw new TranslationError('failed')

  const data = body as {
    responseData?: { translatedText?: unknown }
    responseDetails?: unknown
    responseStatus?: unknown
    quotaFinished?: unknown
  }
  const text = data.responseData?.translatedText
  const details = typeof data.responseDetails === 'string' ? data.responseDetails : ''
  const quoted = typeof text === 'string' ? text : ''

  if (
    data.quotaFinished === true ||
    details.toUpperCase().includes(WARNING) ||
    quoted.toUpperCase().includes(WARNING)
  ) {
    throw new TranslationError('quota')
  }

  if (typeof text !== 'string' || text.trim() === '') throw new TranslationError('failed')

  const status = data.responseStatus
  if (status !== undefined && status !== 200 && status !== '200') {
    throw new TranslationError('failed')
  }
  return text
}

async function fetchOne(
  text: string,
  from: LangCode,
  to: LangCode,
  signal: AbortSignal,
): Promise<string> {
  const query = `q=${encodeURIComponent(text)}&langpair=${encodeURIComponent(`${from}|${to}`)}`

  let response: Response
  try {
    response = await fetch(`${ENDPOINT}?${query}`, { signal })
  } catch (error) {
    if (signal.aborted) throw error
    // Un fetch que ni sale es, en la práctica, no tener red.
    throw new TranslationError('offline')
  }

  if (response.status === 429) throw new TranslationError('quota')
  if (!response.ok) throw new TranslationError('failed')
  return parseResponse(await response.json())
}

export const myMemoryProvider: TranslationProvider = {
  id: 'mymemory',
  async translate(text, from, to, signal) {
    const out: string[] = []
    // En serie y no en paralelo: una ráfaga simultánea se come un 429.
    for (const piece of chunk(text, CHUNK_BYTES)) {
      out.push(await fetchOne(piece, from, to, signal))
    }
    return out.join(' ')
  },
}
