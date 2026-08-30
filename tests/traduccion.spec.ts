import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, type Page, test } from './harness'

const here = dirname(fileURLToPath(import.meta.url))
const fixture = (name: string) => join(here, 'fixtures', name)

const importFile = (page: Page, name: string) =>
  page.locator('input[type=file]').first().setInputFiles(fixture(name))

const card = (page: Page) => page.getByRole('dialog', { name: 'Traducción' })

const ENDPOINT = 'https://api.mymemory.translated.net/'

test.beforeEach(async ({ page }) => {
  // Chromium reciente trae el `Translator` on-device y elegiría ese camino. La
  // prueba tiene que ejercitar siempre el de MyMemory, y no según qué versión
  // del navegador le toque a quien la ejecute.
  await page.addInitScript(() => {
    Object.defineProperty(globalThis, 'Translator', { value: undefined, configurable: true })
  })
})

/** Intercepta el traductor: la suite no toca la red real ni gasta cuota de
 *  nadie. Devuelve el contador de peticiones que llegaron a salir. */
async function mockTranslator(page: Page): Promise<() => number> {
  let calls = 0
  await page.route(`${ENDPOINT}**`, async (route) => {
    calls++
    const q = new URL(route.request().url()).searchParams.get('q') ?? ''
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        responseData: { translatedText: `TRADUCIDO(${q})` },
        responseStatus: 200,
      }),
    })
  })
  return () => calls
}

async function openLibro(page: Page): Promise<void> {
  await importFile(page, 'libro.pdf')
  await page.getByRole('link', { name: 'Abrir libro' }).click()
  await expect(page.locator('canvas.pdf-canvas').first()).toBeVisible()
  await expect(page.getByLabel('Página actual')).toHaveValue('1')
}

/** Arrastra el ratón de punta a punta de un renglón y devuelve la cita. */
async function selectSpan(page: Page, index: number): Promise<string> {
  const span = page.locator('.pdf-page[data-page="1"] .textLayer span').nth(index)
  await expect(span).toBeVisible()
  const box = (await span.boundingBox())!
  await page.mouse.move(box.x + 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width - 2, box.y + box.height / 2, { steps: 12 })
  await page.mouse.up()
  return (await page.evaluate(() => window.getSelection()?.toString() ?? '')).trim()
}

/** Recargar en vez de soltar la selección con Escape: `closeDraft` no toca la
 *  selección del DOM, y un segundo arrastre sobre un texto ya seleccionado lo
 *  toma Chromium por un arrastrar-y-soltar. De paso prueba que la caché vive en
 *  IndexedDB y no en memoria. */
async function reopen(page: Page): Promise<void> {
  await page.reload()
  await expect(page.locator('canvas.pdf-canvas').first()).toBeVisible()
}

async function translateSpan(page: Page, index: number): Promise<string> {
  const quote = await selectSpan(page, index)
  await page.getByRole('button', { name: 'Traducir la selección' }).click()
  return quote
}

test('traducir la selección enseña el texto traducido sobre la hoja', async ({ page }) => {
  await mockTranslator(page)
  await page.goto('/')
  await openLibro(page)

  const quote = await translateSpan(page, 1)

  await expect(card(page)).toBeVisible()
  await expect(card(page)).toContainText(`TRADUCIDO(${quote})`)
  // El par sale escrito: traducir a un idioma que no es el que crees es peor
  // que no traducir.
  await expect(card(page)).toContainText('Inglés → Español')
})

test('volver desde la traducción devuelve los colores sin perder la selección', async ({
  page,
}) => {
  await mockTranslator(page)
  await page.goto('/')
  await openLibro(page)
  await translateSpan(page, 1)

  await page.getByRole('button', { name: 'Volver a las opciones de la selección' }).click()

  await expect(page.getByRole('toolbar', { name: 'Subrayar la selección' })).toBeVisible()
  await page.getByRole('button', { name: 'Subrayar en verde' }).click()
  await expect(page.locator('svg [data-annotation] rect')).toHaveCount(1)
})

test('la segunda vez sale de la caché y no se pide nada', async ({ page }) => {
  const calls = await mockTranslator(page)
  await page.goto('/')
  await openLibro(page)

  const quote = await translateSpan(page, 1)
  await expect(card(page)).toContainText(`TRADUCIDO(${quote})`)
  expect(calls()).toBe(1)

  await reopen(page)
  await translateSpan(page, 1)

  await expect(card(page)).toContainText(`TRADUCIDO(${quote})`)
  expect(calls()).toBe(1)
})

test('sin conexión y sin caché lo dice en vez de quedarse cargando', async ({ page, context }) => {
  await page.goto('/')
  await openLibro(page)
  await context.setOffline(true)

  await translateSpan(page, 1)

  await expect(card(page)).toContainText('Sin conexión')
  await expect(page.getByRole('button', { name: 'Reintentar' })).toBeVisible()
})

test('sin conexión pero con caché la traducción sigue saliendo', async ({ page, context }) => {
  await mockTranslator(page)
  await page.goto('/')
  await openLibro(page)

  const quote = await translateSpan(page, 1)
  await expect(card(page)).toContainText(`TRADUCIDO(${quote})`)

  await page.unroute(`${ENDPOINT}**`)
  await reopen(page)
  await context.setOffline(true)
  await translateSpan(page, 1)

  await expect(card(page)).toContainText(`TRADUCIDO(${quote})`)
})

test('traducir no toca ningún host que no sea el del traductor', async ({ page }) => {
  const outside: string[] = []
  page.on('request', (request) => {
    const url = request.url()
    const local = page.url().split('#')[0]!.replace(/\/$/, '')
    if (url.startsWith(local) || url.startsWith('http://localhost:4173')) return
    if (url.startsWith(ENDPOINT)) return
    outside.push(url)
  })

  await mockTranslator(page)
  await page.goto('/')
  await openLibro(page)
  await translateSpan(page, 1)
  await expect(card(page)).toContainText('TRADUCIDO(')

  expect(outside).toEqual([])
})

test('con la traducción delante, 1–5 no subrayan nada', async ({ page }) => {
  await mockTranslator(page)
  await page.goto('/')
  await openLibro(page)
  await translateSpan(page, 1)

  await page.keyboard.press('3')
  await expect(page.locator('svg [data-annotation] rect')).toHaveCount(0)

  // Y Escape vuelve a las herramientas en vez de cerrar el popover entero.
  await page.keyboard.press('Escape')
  await expect(page.getByRole('toolbar', { name: 'Subrayar la selección' })).toBeVisible()
})

test('el par de idiomas se elige en Ajustes y manda en el popover', async ({ page }) => {
  await mockTranslator(page)
  await page.goto('/')
  await importFile(page, 'libro.pdf')

  await page.getByRole('button', { name: 'Ajustes' }).click()
  await page.getByRole('tab', { name: 'Traducción' }).click()
  await page.getByLabel('Traducir a').selectOption('fr')
  await page.getByRole('button', { name: 'Cerrar los ajustes' }).click()

  await page.getByRole('link', { name: 'Abrir libro' }).click()
  await expect(page.locator('canvas.pdf-canvas').first()).toBeVisible()
  await translateSpan(page, 1)

  await expect(card(page)).toContainText('Inglés → Francés')
})
