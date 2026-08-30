import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, type Page, test } from './harness'

const here = dirname(fileURLToPath(import.meta.url))
const fixture = (name: string) => join(here, 'fixtures', name)

/** El navegador no deja afirmar nada sobre la pantalla, así que se le pone un
 *  `wakeLock` de mentira que apunta cada petición. Lo que se prueba es el
 *  cableado —que se pide al abrir y que se vuelve a pedir al volver—, no que
 *  la pantalla siga encendida. */
async function stubWakeLock(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const calls: string[] = []
    Object.defineProperty(window, '__wakeLock', { value: calls })
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: {
        request: async (type: string) => {
          calls.push(type)
          return { released: false, release: async () => {} }
        },
      },
    })
  })
}

const requests = (page: Page) =>
  page.evaluate(() => (window as unknown as { __wakeLock: string[] }).__wakeLock.length)

/** Oculta la pestaña como haría cambiar de app, y la devuelve. */
async function toggleVisibility(page: Page, state: 'hidden' | 'visible'): Promise<void> {
  await page.evaluate((value) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value })
    document.dispatchEvent(new Event('visibilitychange'))
  }, state)
}

async function openLibro(page: Page): Promise<void> {
  await page.locator('input[type=file]').first().setInputFiles(fixture('libro.pdf'))
  const link = page.getByRole('link', { name: 'Abrir libro' })
  await expect(link).toBeVisible()
  await link.click()
  await expect(page.locator('canvas.pdf-canvas').first()).toBeVisible()
}

/** Rueda sobre el lienzo de lectura, que es quien tiene el scroll. */
async function wheel(page: Page, dy: number): Promise<void> {
  const { width, height } = page.viewportSize()!
  await page.mouse.move(width / 2, height / 2)
  await page.mouse.wheel(0, dy)
}

/** Toque en el centro del papel: es lo que alterna las barras. */
async function tapCenter(page: Page): Promise<void> {
  const { width, height } = page.viewportSize()!
  await page.mouse.click(width / 2, height / 2)
}

const topOf = async (page: Page, selector: string): Promise<number> => {
  const box = await page.locator(selector).boundingBox()
  return box?.y ?? NaN
}

const bottomOf = async (page: Page, selector: string): Promise<number> => {
  const box = await page.locator(selector).boundingBox()
  return box === null ? NaN : box.y + box.height
}

test.describe('en el teléfono', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test.beforeEach(async ({ page }) => {
    await stubWakeLock(page)
    await page.goto('/')
  })

  test('las barras se van y vuelven con un toque en el centro', async ({ page }) => {
    await openLibro(page)
    await expect(page.locator('nav')).toBeVisible()

    // WebKit devuelve 843.98 donde Chromium devuelve 844: el borde se compara
    // con un píxel de holgura o la prueba falla por el redondeo, no por el
    // comportamiento.
    const { height } = page.viewportSize()!

    await tapCenter(page)
    // Fuera de la ventana, no ocultas: el `translateY` las saca por abajo.
    await expect.poll(() => topOf(page, 'nav')).toBeGreaterThanOrEqual(height - 1)
    await expect.poll(() => bottomOf(page, 'header')).toBeLessThanOrEqual(1)

    await tapCenter(page)
    await expect.poll(() => topOf(page, 'nav')).toBeLessThan(height - 1)
    await expect.poll(() => bottomOf(page, 'header')).toBeGreaterThan(1)
  })

  test('leer no las mueve: el scroll ya no decide por ti', async ({ page }) => {
    await openLibro(page)
    const { height } = page.viewportSize()!

    await wheel(page, 600)
    await page.waitForTimeout(200)
    expect(await topOf(page, 'nav')).toBeLessThan(height - 1)
    expect(await bottomOf(page, 'header')).toBeGreaterThan(1)
  })

  test('un toque en el borde no cuenta: ahí se apoya el pulgar', async ({ page }) => {
    await openLibro(page)
    const { height } = page.viewportSize()!

    await page.mouse.click(12, height / 2)
    await page.waitForTimeout(250)
    expect(await topOf(page, 'nav')).toBeLessThan(height - 1)
  })

  test('la primera página no nace debajo de la barra', async ({ page }) => {
    await openLibro(page)
    const header = await bottomOf(page, 'header')
    const sheet = await topOf(page, '.pdf-page[data-page="1"]')
    expect(sheet).toBeGreaterThanOrEqual(header)
  })

  test('saltar a una página tampoco la deja debajo de la barra', async ({ page }) => {
    // No es solo la primera: el salto deja la página a 8 px del borde del
    // scroller, y con la barra flotando encima ese borde está tapado.
    await openLibro(page)
    await page.getByRole('button', { name: 'Panel lateral' }).click()
    await page.getByRole('button', { name: 'Ir a la página 4' }).click()

    const header = await bottomOf(page, 'header')
    await expect
      .poll(() => topOf(page, '.pdf-page[data-page="4"]'))
      .toBeGreaterThanOrEqual(header)
  })

  test('pide que no se apague la pantalla al abrir un documento', async ({ page }) => {
    expect(await requests(page)).toBe(0)
    await openLibro(page)
    await expect.poll(() => requests(page)).toBe(1)
  })

  test('vuelve a pedirlo al volver a la pestaña', async ({ page }) => {
    await openLibro(page)
    await expect.poll(() => requests(page)).toBe(1)

    await toggleVisibility(page, 'hidden')
    await toggleVisibility(page, 'visible')
    await expect.poll(() => requests(page)).toBe(2)
  })

  test('lo suelta al volver a la biblioteca', async ({ page }) => {
    await openLibro(page)
    await expect.poll(() => requests(page)).toBe(1)

    await page.getByRole('button', { name: 'Volver a la biblioteca' }).click()
    await toggleVisibility(page, 'hidden')
    await toggleVisibility(page, 'visible')
    // Fuera del lector nadie lo vuelve a pedir.
    expect(await requests(page)).toBe(1)
  })
})

test.describe('en escritorio', () => {
  test.use({ viewport: { width: 1280, height: 860 } })

  test.beforeEach(async ({ page }) => {
    await page.goto('/')
  })

  test('la barra no se mueve al scrollear', async ({ page }) => {
    await openLibro(page)
    const before = await topOf(page, 'header')

    await wheel(page, 600)
    await page.waitForTimeout(300)

    expect(await topOf(page, 'header')).toBe(before)
  })
})
