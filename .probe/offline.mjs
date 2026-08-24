import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { webkit, chromium, firefox } from '@playwright/test'

const name = process.argv[2] ?? 'webkit'
const persistent = process.argv[3] === 'persistent'
const engines = { webkit, chromium, firefox }

let context
if (persistent) {
  context = await engines[name].launchPersistentContext(mkdtempSync(join(tmpdir(), 'p-')), {})
} else {
  const browser = await engines[name].launch()
  context = await browser.newContext()
}
const page = context.pages()[0] ?? (await context.newPage())
page.on('console', (m) => console.log(`[${m.type()}]`, m.text().slice(0, 200)))
page.on('pageerror', (e) => console.log('[pageerror]', e.message))

await page.goto('http://localhost:4173/')
const reg = await page.evaluate(async () => {
  if (!('serviceWorker' in navigator)) return 'no serviceWorker api'
  const r = await navigator.serviceWorker.ready
  return `scope=${r.scope} active=${r.active?.state}`
})
console.log(name, persistent ? '(persistent)' : '(ephemeral)', 'sw:', reg)

const caches = await page.evaluate(() => caches.keys())
console.log('cache keys:', caches)
const count = await page.evaluate(async () => {
  const keys = await caches.keys()
  let n = 0
  for (const k of keys) n += (await (await caches.open(k)).keys()).length
  return n
})
console.log('cached entries:', count)

await context.setOffline(true)
try {
  await page.reload({ timeout: 15000 })
  console.log('reload offline: ok ·', (await page.title()) || '(sin título)')
  console.log('body:', (await page.locator('body').innerText()).slice(0, 120).replace(/\n/g, ' | '))
} catch (err) {
  console.log('reload offline FAILED:', err.message.split('\n')[0])
}
await context.setOffline(false)
await context.close()
