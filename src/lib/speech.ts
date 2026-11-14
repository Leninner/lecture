/** Pronunciación en inglés con la Web Speech API del navegador: sin red, sin
 *  clave y sin coste. Las voces son las del sistema, así que la calidad cambia
 *  de un dispositivo a otro; se elige la mejor inglesa que haya. */

export const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window

/** Voces que suelen sonar naturales, por orden de preferencia. */
const PREFERRED = ['Samantha', 'Google US English', 'Ava', 'Allison', 'Alex', 'Daniel', 'Karen']

let cached: SpeechSynthesisVoice | null = null

function pickVoice(): SpeechSynthesisVoice | null {
  if (cached) return cached
  const voices = speechSynthesis.getVoices().filter((v) => /^en[-_]/i.test(v.lang))
  if (voices.length === 0) return null
  const score = (v: SpeechSynthesisVoice) => {
    let s = 0
    const i = PREFERRED.findIndex((name) => v.name.startsWith(name))
    if (i >= 0) s += 100 - i
    if (/premium|enhanced|natural/i.test(v.name)) s += 50
    if (/^en[-_]US/i.test(v.lang)) s += 10
    if (v.localService) s += 5
    return s
  }
  cached = [...voices].sort((a, b) => score(b) - score(a))[0] ?? null
  return cached
}

// Chrome carga las voces tarde: la primera llamada a `getVoices()` viene vacía.
if (canSpeak) {
  speechSynthesis.addEventListener('voiceschanged', () => {
    cached = null
  })
  speechSynthesis.getVoices()
}

/** Lee `text` en inglés. Corta lo que estuviera sonando antes. */
export function speak(text: string, handlers: { onEnd?: () => void } = {}) {
  if (!canSpeak) return
  speechSynthesis.cancel()
  const utterance = new SpeechSynthesisUtterance(text)
  const voice = pickVoice()
  if (voice) utterance.voice = voice
  utterance.lang = voice?.lang ?? 'en-US'
  utterance.rate = 0.9
  utterance.onend = () => handlers.onEnd?.()
  utterance.onerror = () => handlers.onEnd?.()
  speechSynthesis.speak(utterance)
}

export function stopSpeaking() {
  if (canSpeak) speechSynthesis.cancel()
}
