import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, type Locator, type Page, test } from './harness'

const here = dirname(fileURLToPath(import.meta.url))
const fixture = (name: string) => join(here, 'fixtures', name)

const importFile = (page: Page, name: string) =>
  page.locator('input[type=file]').first().setInputFiles(fixture(name))

const pageField = (page: Page) => page.getByLabel('Página actual')
const canvases = (page: Page) => page.locator('canvas.pdf-canvas')
const sheet = (page: Page, n: number) => page.locator(`.pdf-page[data-page="${n}"]`)

/** Ancho pintado de una página, que es lo que mueve el zoom. */
const sheetWidth = async (locator: Locator): Promise<number> => {
  const box = await locator.boundingBox()
  return box?.width ?? 0
}

async function openLibro(page: Page): Promise<void> {
  await importFile(page, 'libro.pdf')
  await expect(page.getByRole('link', { name: 'Abrir libro' })).toBeVisible()
  await page.getByRole('link', { name: 'Abrir libro' }).click()
  await expect(pageField(page)).toHaveValue('1')
}

test.use({ viewport: { width: 1280, height: 860 } })

test.beforeEach(async ({ page }) => {
  await page.goto('/')
})

test('abrir una tarjeta lleva al lector y pinta la página con su texto encima', async ({ page }) => {
  await openLibro(page)

  await expect(page.getByText('de 6')).toBeVisible()
  await expect(canvases(page).first()).toBeVisible()
  // La capa de texto es la del PDF, no un dibujo: se puede leer y seleccionar.
  await expect(page.locator('.textLayer').first()).toContainText('La casa del muelle')
  await expect(page.getByText('Guardado localmente')).toBeVisible()
})

test('el texto del PDF se puede seleccionar y cae justo encima del dibujo', async ({ page }) => {
  await openLibro(page)
  const line = page.locator('.textLayer span').nth(1)
  await expect(line).toBeVisible()

  const box = (await line.boundingBox())!
  await page.mouse.move(box.x + 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width - 2, box.y + box.height / 2, { steps: 12 })
  await page.mouse.up()

  const selected = await page.evaluate(() => window.getSelection()?.toString() ?? '')
  expect(selected).toBe('El invierno llegó a la costa antes de lo previsto y las barcas')
})

test('solo se renderizan las páginas cercanas', async ({ page }) => {
  await openLibro(page)
  await expect(canvases(page).first()).toBeVisible()

  // Seis páginas en el documento, pero solo las de alrededor llevan lienzo.
  const painted = await canvases(page).count()
  expect(painted).toBeGreaterThan(0)
  expect(painted).toBeLessThan(6)

  await pageField(page).fill('6')
  await pageField(page).press('Enter')
  await expect(sheet(page, 6).locator('canvas')).toBeVisible()
  await expect(sheet(page, 1).locator('canvas')).toHaveCount(0)
})

test('el zoom agranda la página y el ajuste a ancho la devuelve a su sitio', async ({ page }) => {
  await openLibro(page)
  const first = sheet(page, 1)
  const fit = await sheetWidth(first)
  expect(fit).toBeGreaterThan(600)

  await page.getByRole('button', { name: 'Acercar' }).click()
  await expect.poll(() => sheetWidth(first)).toBeGreaterThan(fit)

  await page.getByRole('radio', { name: 'Ancho', exact: true }).click()
  await expect.poll(async () => Math.round(await sheetWidth(first))).toBe(Math.round(fit))
})

test('el ajuste a página mete la hoja entera en la ventana', async ({ page }) => {
  await openLibro(page)
  await page.getByRole('radio', { name: 'Página', exact: true }).click()

  await expect
    .poll(async () => (await sheet(page, 1).boundingBox())?.height ?? 0)
    .toBeLessThan(780)
})

test('⌘\\ recoge el panel lateral y las miniaturas llevan a su página', async ({ page }) => {
  await openLibro(page)
  const thumb = page.getByRole('button', { name: 'Ir a la página 3' })
  await expect(thumb).toBeVisible()

  await page.keyboard.press('ControlOrMeta+\\')
  await expect(thumb).toHaveCount(0)

  await page.keyboard.press('ControlOrMeta+\\')
  await expect(thumb).toBeVisible()
  await thumb.click()
  await expect(pageField(page)).toHaveValue('3')
})

test('el índice del PDF navega por capítulos', async ({ page }) => {
  await openLibro(page)
  await page.getByRole('radio', { name: 'Índice' }).click()

  await expect(page.getByRole('button', { name: 'Uno · La casa del muelle' })).toBeVisible()
  await page.getByRole('button', { name: 'Tres · Marzo' }).click()
  await expect(pageField(page)).toHaveValue('5')
})

test('un PDF sin marcadores lo dice en vez de dejar el panel en blanco', async ({ page }) => {
  await importFile(page, 'sample.pdf')
  await page.getByRole('link', { name: 'Abrir sample' }).click()
  await expect(pageField(page)).toHaveValue('1')

  await page.getByRole('radio', { name: 'Índice' }).click()
  await expect(page.getByText('Sin índice')).toBeVisible()
})

test('⌘F busca en todo el documento, resalta y salta entre coincidencias', async ({ page }) => {
  await openLibro(page)

  await page.keyboard.press('ControlOrMeta+f')
  const field = page.getByLabel('Buscar en el documento')
  await expect(field).toBeFocused()
  await field.fill('contraventanas')

  await expect(page.getByText('1 de 2')).toBeVisible()
  await expect(page.locator('.textLayer mark').first()).toBeVisible()

  await field.press('Enter')
  await expect(page.getByText('2 de 2')).toBeVisible()
  await expect(pageField(page)).toHaveValue('4')

  await field.press('Escape')
  await expect(page.locator('.textLayer mark')).toHaveCount(0)
})

test('la búsqueda ignora tildes y mayúsculas', async ({ page }) => {
  await openLibro(page)
  await page.keyboard.press('ControlOrMeta+f')
  const field = page.getByLabel('Buscar en el documento')

  // En el PDF pone «aprendió»; se escribe sin tilde y aun así aparece.
  await field.fill('APRENDIO')
  await expect(page.getByText('1 de 1')).toBeVisible()

  await field.fill('zzzz')
  await expect(page.getByText('Nada')).toBeVisible()
})

test('la posición se guarda y el documento se reabre donde se dejó', async ({ page }) => {
  await openLibro(page)
  await pageField(page).fill('4')
  await pageField(page).press('Enter')
  await expect(sheet(page, 4).locator('canvas')).toBeVisible()

  await page.getByRole('button', { name: 'Volver a la biblioteca' }).click()
  await expect(page.getByRole('heading', { name: 'Todos los libros' })).toBeVisible()
  await expect(page.getByText(/67\s?%/)).toBeVisible()

  await page.getByRole('link', { name: 'Abrir libro' }).click()
  await expect(pageField(page)).toHaveValue('4')
})

test('el lector sobrevive a la recarga', async ({ page }) => {
  await openLibro(page)
  await page.reload()
  await expect(page.locator('.textLayer').first()).toContainText('La casa del muelle')
})

test('un PDF protegido vuelve a pedir la contraseña al abrirlo', async ({ page }) => {
  await importFile(page, 'locked.pdf')
  await page.getByLabel('Contraseña de locked.pdf').fill('1234')
  await page.getByRole('button', { name: 'Abrir' }).click()
  await expect(page.getByRole('link', { name: 'Abrir locked' })).toBeVisible()

  await page.getByRole('link', { name: 'Abrir locked' }).click()
  await expect(page.getByRole('heading', { name: 'Documento protegido' })).toBeVisible()

  const field = page.getByLabel('Contraseña del documento')
  await field.fill('incorrecta')
  await page.getByRole('button', { name: 'Abrir' }).click()
  await expect(page.getByText('La contraseña no es correcta.')).toBeVisible()

  await field.fill('1234')
  await page.getByRole('button', { name: 'Abrir' }).click()
  await expect(pageField(page)).toHaveValue('1')
})

test('un documento que ya no está no rompe el lector', async ({ page }) => {
  await page.goto('/#/leer/no-existe')

  await expect(page.getByRole('heading', { name: 'No se pudo abrir' })).toBeVisible()
  await page.getByRole('button', { name: 'Ir a la biblioteca' }).click()
  await expect(page.getByText('Arrastra tu PDF aquí')).toBeVisible()
})

test('leer no genera ni una petición fuera del propio origen', async ({ page, baseURL }) => {
  const foreign: string[] = []
  page.on('request', (request) => {
    const url = request.url()
    if (!url.startsWith(baseURL!) && !url.startsWith('data:') && !url.startsWith('blob:')) {
      foreign.push(url)
    }
  })

  await openLibro(page)
  await page.keyboard.press('ControlOrMeta+f')
  await page.getByLabel('Buscar en el documento').fill('marzo')
  await expect(page.getByText('1 de 2')).toBeVisible()

  expect(foreign).toEqual([])
})
