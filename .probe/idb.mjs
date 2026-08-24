import { webkit, firefox, chromium } from '@playwright/test'

const name = process.argv[2] ?? 'webkit'
const engines = { webkit, firefox, chromium }
const browser = await engines[name].launch()
const page = await browser.newPage()
page.on('console', (m) => console.log(`[${m.type()}]`, m.text()))

await page.goto('http://localhost:4173/')

const result = await page.evaluate(async () => {
  const open = (name, upgrade) =>
    new Promise((resolve, reject) => {
      const request = indexedDB.open(name, 1)
      request.onupgradeneeded = () => upgrade(request.result)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })

  const put = (db, value) =>
    new Promise((resolve, reject) => {
      const tx = db.transaction('t', 'readwrite')
      const request = tx.objectStore('t').put({ id: Math.random().toString(36), value })
      request.onsuccess = () => resolve('ok')
      request.onerror = () => reject(request.error)
      tx.onerror = () => reject(tx.error)
    })

  const db = await open('probe', (d) => d.createObjectStore('t', { keyPath: 'id' }))
  const bytes = new Uint8Array(2048).fill(7)
  const out = {}

  const tries = {
    'Blob from Uint8Array': () => new Blob([bytes], { type: 'application/pdf' }),
    'Blob empty': () => new Blob([], { type: 'application/pdf' }),
    'Blob from string': () => new Blob(['hola'], { type: 'text/plain' }),
    'ArrayBuffer': () => bytes.buffer.slice(0),
    'Uint8Array': () => new Uint8Array(bytes),
  }

  for (const [label, make] of Object.entries(tries)) {
    try {
      out[label] = await put(db, make())
    } catch (err) {
      out[label] = `${err?.name}: ${err?.message}`
    }
  }

  out['persisted'] = await navigator.storage?.persisted?.().catch(() => 'throws')
  out['estimate'] = await navigator.storage
    ?.estimate?.()
    .then((e) => JSON.stringify(e))
    .catch((e) => `throws ${e}`)
  out['canPersist'] = typeof navigator.storage?.persist
  return out
})

console.log(name, JSON.stringify(result, null, 2))
await browser.close()
