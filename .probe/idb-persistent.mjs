import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { webkit } from '@playwright/test'

// La misma prueba, pero con perfil en disco: si el Blob entra aquí y no en un
// contexto efímero, el problema es del arnés y no de WebKit.
const dir = mkdtempSync(join(tmpdir(), 'marca-webkit-'))
const context = await webkit.launchPersistentContext(dir, {})
const page = await context.newPage()
await page.goto('http://localhost:4173/')

const result = await page.evaluate(async () => {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open('probe2', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('t', { keyPath: 'id' })
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction('t', 'readwrite')
      const request = tx.objectStore('t').put({ id: 'a', value: new Blob(['hola']) })
      request.onsuccess = () => resolve()
      request.onerror = () => reject(request.error)
    })
    return 'blob ok'
  } catch (err) {
    return `${err?.name}: ${err?.message}`
  }
})

console.log('persistent webkit:', result, '\nprofile:', dir)
await context.close()
