import { webkit, firefox, chromium } from '@playwright/test'

const name = process.argv[2] ?? 'webkit'
const engines = { webkit, firefox, chromium }
const browser = await engines[name].launch()
const page = await browser.newPage({ viewport: { width: 1280, height: 860 } })

page.on('console', (m) => console.log(`[console.${m.type()}]`, m.text()))
page.on('pageerror', (e) => console.log('[pageerror]', e.message, '\n', e.stack))
page.on('requestfailed', (r) => console.log('[requestfailed]', r.url(), r.failure()?.errorText))
page.on('response', (r) => {
  if (r.status() >= 400) console.log('[http]', r.status(), r.url())
})

await page.goto('http://localhost:4173/')
await page.waitForTimeout(500)
console.log('--- importing')
await page
  .locator('input[type=file]')
  .first()
  .setInputFiles(new URL('../tests/fixtures/sample.pdf', import.meta.url).pathname)
await page.waitForTimeout(4000)
console.log('--- body text ---')
console.log((await page.locator('body').innerText()).slice(0, 1200))
await browser.close()
