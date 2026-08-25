import { db } from '../db'
import type { LangCode } from './languages'

export const CACHE_LIMIT = 2000
export const CACHE_DROP = 200

/** FNV-1a de 32 bits, escrito a mano: no merece una dependencia y da igual que
 *  colisione, porque al leer se compara el texto entero. */
function hash(text: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(36)
}

export function cacheKey(text: string, from: LangCode, to: LangCode): string {
  return `${from}|${to}|${hash(text)}`
}

export async function readCache(
  text: string,
  from: LangCode,
  to: LangCode,
): Promise<string | null> {
  const row = await db.translations.get(cacheKey(text, from, to))
  return row && row.text === text ? row.result : null
}

export async function writeCache(
  text: string,
  from: LangCode,
  to: LangCode,
  result: string,
): Promise<void> {
  await db.translations.put({ key: cacheKey(text, from, to), text, result, at: Date.now() })
  await pruneCache(CACHE_LIMIT, CACHE_DROP)
}

/** El único momento en que la tabla crece es el único en que hace falta
 *  mirarla: sin cron, sin timers y sin estado. */
export async function pruneCache(limit: number, drop: number): Promise<void> {
  const count = await db.translations.count()
  if (count <= limit) return
  const oldest = await db.translations.orderBy('at').limit(drop).primaryKeys()
  await db.translations.bulkDelete(oldest)
}
