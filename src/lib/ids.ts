const DEVICE_KEY = 'lecture-xi.deviceId'

/** UUID v4. `crypto.randomUUID` solo existe en contexto seguro; el fallback
 *  cubre probar la PWA por IP local sobre http. */
export function uuid(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()

  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6]! & 0x0f) | 0x40
  b[8] = (b[8]! & 0x3f) | 0x80
  const hex = [...b].map((n) => n.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

let cached: string | null = null

/** Identidad estable de este navegador. Va en cada registro para poder
 *  resolver conflictos cuando exista sync, sin necesitar cuenta. */
export function getDeviceId(): string {
  if (cached) return cached
  try {
    const stored = localStorage.getItem(DEVICE_KEY)
    if (stored) return (cached = stored)
    const fresh = uuid()
    localStorage.setItem(DEVICE_KEY, fresh)
    return (cached = fresh)
  } catch {
    // Modo privado con storage bloqueado: id efímero, la app sigue viva.
    return (cached = uuid())
  }
}
