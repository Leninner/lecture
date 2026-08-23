import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, type Page, test } from '@playwright/test'

const here = dirname(fileURLToPath(import.meta.url))
const fixture = (name: string) => join(here, 'fixtures', name)

const importFile = (page: Page, name: string) =>
  page.locator('input[type=file]').first().setInputFiles(fixture(name))

/** El service worker precachea durante `install`, y `ready` solo resuelve
 *  cuando ya está activado: esperar aquí es esperar al precache. */
const swReady = (page: Page) =>
  page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined))

test.use({ viewport: { width: 1280, height: 860 } })

test('el manifiesto y los iconos se sirven desde el propio origen', async ({ request }) => {
  const response = await request.get('/manifest.webmanifest')
  expect(response.ok()).toBe(true)

  const manifest = (await response.json()) as {
    name: string
    display: string
    icons: Array<{ src: string; sizes: string; purpose?: string }>
  }
  expect(manifest.name).toBe('Marca')
  expect(manifest.display).toBe('standalone')
  expect(manifest.icons.map((i) => i.sizes)).toContain('512x512')
  expect(manifest.icons.some((i) => i.purpose === 'maskable')).toBe(true)

  for (const icon of manifest.icons) {
    const file = await request.get(`/${icon.src}`)
    expect(file.ok(), icon.src).toBe(true)
    expect(file.headers()['content-type']).toContain('image/png')
  }
})

test('el precache lleva pdf.js y las fuentes base, pero no los 169 cmaps', async ({ request }) => {
  const sw = await (await request.get('/sw.js')).text()

  // Sin el worker no se abre un PDF sin conexión.
  expect(sw).toContain('pdf.worker.min')
  expect(sw).toContain('standard_fonts/')
  // Fuera: 169 bcmaps y 1,7 MB de wasm que la mayoría de PDFs no pide nunca.
  expect(sw).not.toContain('cmaps/')
  expect(sw).not.toContain('pdfjs/wasm/')
})

test('la app abre sin conexión y un documento guardado se lee entero', async ({
  page,
  context,
}) => {
  await page.goto('/')
  await importFile(page, 'libro.pdf')
  await expect(page.getByRole('link', { name: 'Abrir libro' })).toBeVisible()
  await swReady(page)

  await context.setOffline(true)
  await page.reload()

  // El shell abre y la biblioteca sigue ahí: los PDFs viven en IndexedDB.
  await expect(page.getByRole('link', { name: 'Abrir libro' })).toBeVisible()

  // Y el lector entero —su chunk, pdf.js y el worker— sale del precache.
  await page.getByRole('link', { name: 'Abrir libro' }).click()
  await expect(page.getByLabel('Página actual')).toHaveValue('1')
  await expect(page.locator('canvas.pdf-canvas').first()).toBeVisible()
  await expect(page.locator('.textLayer').first()).toContainText('La casa del muelle')

  await context.setOffline(false)
})

test('sin conexión también se puede anotar y lo guardado sobrevive', async ({ page, context }) => {
  await page.goto('/')
  await importFile(page, 'libro.pdf')
  await expect(page.getByRole('link', { name: 'Abrir libro' })).toBeVisible()
  await swReady(page)

  await context.setOffline(true)
  await page.reload()
  await page.getByRole('link', { name: 'Abrir libro' }).click()
  await expect(page.locator('canvas.pdf-canvas').first()).toBeVisible()

  const span = page.locator('.pdf-page[data-page="1"] .textLayer span').nth(1)
  const box = (await span.boundingBox())!
  await page.mouse.move(box.x + 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width - 2, box.y + box.height / 2, { steps: 12 })
  await page.mouse.up()
  await page.getByRole('button', { name: 'Subrayar en verde' }).click()
  await expect(page.locator('svg [data-annotation] rect')).toHaveCount(1)

  await page.reload()
  await expect(page.locator('svg [data-annotation] rect')).toHaveCount(1)
  await context.setOffline(false)
})
