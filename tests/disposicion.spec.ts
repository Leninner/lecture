import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, type Page, test } from './harness'

const here = dirname(fileURLToPath(import.meta.url))
const fixture = (name: string) => join(here, 'fixtures', name)

/** Fija la preferencia antes de que arranque la app: el store la lee al
 *  construirse, así que ponerla después no serviría de nada. */
const usePref = (page: Page, pref: string) =>
  page.addInitScript((value) => localStorage.setItem('lecture-xi.layout', value), pref)

async function openLibro(page: Page): Promise<void> {
  await page.goto('/')
  await page.locator('input[type=file]').first().setInputFiles(fixture('libro.pdf'))
  const link = page.getByRole('link', { name: 'Abrir libro' })
  await expect(link).toBeVisible()
  await link.click()
  await expect(page.locator('canvas.pdf-canvas').first()).toBeVisible()
  await page.waitForTimeout(500)
}

/** El contenedor de scroll del lector. */
const scroller = (page: Page) =>
  page.evaluate(() => {
    const el = document.querySelector('.pdf-page')?.closest('[tabindex="-1"]') as HTMLElement
    return {
      snap: getComputedStyle(el).scrollSnapType,
      scrollW: el.scrollWidth,
      scrollH: el.scrollHeight,
      clientW: el.clientWidth,
      clientH: el.clientHeight,
    }
  })

/** Caja de una página concreta. */
const sheet = (page: Page, n: number) =>
  page.locator(`.pdf-page[data-page="${n}"]`).boundingBox()

test.describe('escritorio', () => {
  test.use({ viewport: { width: 1280, height: 860 } })

  test('con ratón, «Auto» sigue siendo el scroll continuo de siempre', async ({ page }) => {
    await openLibro(page)
    const box = await scroller(page)
    expect(box.snap).toBe('none')
    // Vertical: hay recorrido a lo alto y no a lo ancho.
    expect(box.scrollH).toBeGreaterThan(box.clientH)
    expect(box.scrollW).toBeLessThanOrEqual(box.clientW + 1)
  })

  test('libro pone dos hojas lado a lado', async ({ page }) => {
    await usePref(page, 'book')
    await openLibro(page)

    // La portada va suelta, así que el primer pliego es 2-3.
    const left = await sheet(page, 2)
    const right = await sheet(page, 3)
    expect(left).not.toBeNull()
    expect(right).not.toBeNull()
    expect(Math.abs(left!.y - right!.y)).toBeLessThan(2)
    expect(right!.x).toBeGreaterThan(left!.x + left!.width - 1)
  })

  test('la portada se queda sola', async ({ page }) => {
    await usePref(page, 'book')
    await openLibro(page)
    const first = await sheet(page, 1)
    const second = await sheet(page, 2)
    expect(second!.y).toBeGreaterThan(first!.y + first!.height - 1)
  })

  test('swipe pone el recorrido en horizontal', async ({ page }) => {
    await usePref(page, 'swipe')
    await openLibro(page)

    const box = await scroller(page)
    expect(box.snap).toBe('x mandatory')
    expect(box.scrollW).toBeGreaterThan(box.clientW)

    const one = await sheet(page, 1)
    const two = await sheet(page, 2)
    expect(two!.x).toBeGreaterThan(one!.x + one!.width - 1)
    expect(Math.abs(one!.y - two!.y)).toBeLessThan(2)
  })
})

test.describe('pantalla estrecha', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('libro guardado cae a continuo cuando no caben dos hojas', async ({ page }) => {
    await usePref(page, 'book')
    await openLibro(page)

    const box = await scroller(page)
    expect(box.snap).toBe('none')
    // Una debajo de otra, no lado a lado.
    const one = await sheet(page, 1)
    const two = await sheet(page, 2)
    expect(two!.y).toBeGreaterThan(one!.y + one!.height - 1)
  })

  test('una página cada vez encaja en el eje vertical', async ({ page }) => {
    await usePref(page, 'page')
    await openLibro(page)

    const box = await scroller(page)
    expect(box.snap).toBe('y mandatory')
    expect(box.scrollH).toBeGreaterThan(box.clientH)
  })

  test('encajada, la página no queda debajo de la barra', async ({ page }) => {
    await usePref(page, 'page')
    await openLibro(page)

    const header = await page.locator('header').boundingBox()
    const one = await sheet(page, 1)
    expect(one!.y).toBeGreaterThanOrEqual(header!.y + header!.height - 1)
  })

  test('saltar a una página tampoco la deja debajo de la barra', async ({ page }) => {
    await usePref(page, 'page')
    await openLibro(page)

    await page.getByRole('button', { name: 'Panel lateral' }).click()
    await page.getByRole('button', { name: 'Ir a la página 4' }).click()
    await page.waitForTimeout(400)

    const header = await page.locator('header').boundingBox()
    const four = await sheet(page, 4)
    expect(four!.y).toBeGreaterThanOrEqual(header!.y + header!.height - 1)
  })
})

test.describe('el ajuste', () => {
  test.use({ viewport: { width: 1280, height: 860 } })

  test('cambiar la disposición en Ajustes se nota en el lector', async ({ page }) => {
    await openLibro(page)
    expect((await scroller(page)).snap).toBe('none')

    // En escritorio la toolbar del lector no lleva Ajustes: se va por la ruta.
    await page.goto('/#/ajustes')
    await page.getByRole('radio', { name: 'Swipe' }).click()
    await page.goBack()

    await expect(page.locator('canvas.pdf-canvas').first()).toBeVisible()
    await expect.poll(async () => (await scroller(page)).snap).toBe('x mandatory')
  })
})
