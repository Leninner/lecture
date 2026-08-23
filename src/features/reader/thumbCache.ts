// Las miniaturas se guardan como dataURL, no como lienzos: quinientos canvas
// de 188×243 se comen cien megas y una imagen webp pesa unos quince kilobytes.
const cache = new Map<string, string>()
let queue: Promise<unknown> = Promise.resolve()

export const thumbKey = (docId: string, pageNumber: number): string => `${docId}:${pageNumber}`

export const readThumb = (key: string): string | null => cache.get(key) ?? null

export const writeThumb = (key: string, dataUrl: string): void => {
  cache.set(key, dataUrl)
}

/** En serie: cinco miniaturas a la vez pelean con la página que se está
 *  leyendo por el mismo worker. */
export function enqueueThumb<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task)
  queue = run.catch(() => undefined)
  return run
}

/** Al cerrar un documento sus miniaturas dejan de servir para nada. */
export function dropThumbnails(docId: string): void {
  for (const key of cache.keys()) {
    if (key.startsWith(`${docId}:`)) cache.delete(key)
  }
}
