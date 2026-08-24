const ASKED_KEY = 'lecture-xi.persistRequested'

export interface StorageStatus {
  usage: number
  quota: number
  /** 0–1. 0 si el navegador no informa cuota. */
  ratio: number
  persisted: boolean
}

/** Se pide en el primer upload, no al arrancar: Firefox muestra un permiso y
 *  pedirlo antes de que el usuario haya guardado nada garantiza un «no». */
export async function requestPersistence(): Promise<boolean> {
  if (!navigator.storage?.persist) return false
  try {
    if (await navigator.storage.persisted()) return true
    if (localStorage.getItem(ASKED_KEY) === '1') return false
    localStorage.setItem(ASKED_KEY, '1')
    return await navigator.storage.persist()
  } catch {
    return false
  }
}

export async function readStorageStatus(): Promise<StorageStatus | null> {
  if (!navigator.storage?.estimate) return null
  try {
    const { usage = 0, quota = 0 } = await navigator.storage.estimate()
    const persisted = (await navigator.storage.persisted?.()) ?? false
    return { usage, quota, ratio: quota > 0 ? usage / quota : 0, persisted }
  } catch {
    return null
  }
}

export const STORAGE_WARN_RATIO = 0.8
