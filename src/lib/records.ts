import { getDeviceId, uuid } from './ids'

/** Campos que lleva *todo* registro. Nunca se borra físicamente: `deleted`
 *  marca la baja para que un sync futuro pueda propagarla. */
export interface BaseRecord {
  id: string
  createdAt: number
  updatedAt: number
  deviceId: string
  deleted: boolean
}

export function baseRecord(): BaseRecord {
  const now = Date.now()
  return { id: uuid(), createdAt: now, updatedAt: now, deviceId: getDeviceId(), deleted: false }
}

/** Aplica un parche sellando `updatedAt` y `deviceId` con este dispositivo. */
export function touch<T extends BaseRecord>(record: T, patch: Partial<T>): T {
  return { ...record, ...patch, updatedAt: Date.now(), deviceId: getDeviceId() }
}

export const isLive = <T extends BaseRecord>(r: T): boolean => !r.deleted
