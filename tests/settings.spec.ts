import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, type Page, test } from './harness'

const here = dirname(fileURLToPath(import.meta.url))
const fixture = (name: string) => join(here, 'fixtures', name)

const importFile = (page: Page, name: string) =>
  page.locator('input[type=file]').first().setInputFiles(fixture(name))

const shapes = (page: Page) => page.locator('svg [data-annotation] rect')

/** Dispara algo que descarga y devuelve el nombre y el contenido del archivo. */
async function grab(
  page: Page,
  trigger: () => Promise<void>,
): Promise<{ name: string; text: string }> {
  const [download] = await Promise.all([page.waitForEvent('download'), trigger()])
  const path = await download.path()
  return { name: download.suggestedFilename(), text: await readFile(path, 'utf8') }
}

/** Subraya un renglón de la página 1 y devuelve la cita. */
async function highlight(page: Page, index: number, color = 'verde'): Promise<string> {
  const span = page.locator(`.pdf-page[data-page="1"] .textLayer span`).nth(index)
  await expect(span).toBeVisible()
  const box = (await span.boundingBox())!
  await page.mouse.move(box.x + 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width - 2, box.y + box.height / 2, { steps: 12 })
  await page.mouse.up()
  const quote = (await page.evaluate(() => window.getSelection()?.toString() ?? '')).trim()
  await page.getByRole('button', { name: `Subrayar en ${color}` }).click()
  return quote
}

async function openLibro(page: Page): Promise<void> {
  await importFile(page, 'libro.pdf')
  await page.getByRole('link', { name: 'Abrir libro' }).click()
  await expect(page.getByLabel('Página actual')).toHaveValue('1')
  await expect(page.locator('canvas.pdf-canvas').first()).toBeVisible()
}

const openSettings = async (page: Page): Promise<void> => {
  await page.getByRole('button', { name: 'Ajustes' }).click()
  await expect(page.getByRole('heading', { name: 'Ajustes' })).toBeVisible()
}

/** Los ajustes ya no son una columna única: cada grupo vive en su sección y
 *  se entra por el raíl. Abre siempre en «Preferencias». */
const openPane = async (page: Page, name: string): Promise<void> => {
  await page.getByRole('tab', { name }).click()
  await expect(page.getByRole('heading', { name, level: 2, exact: true })).toBeVisible()
}

const openStorage = async (page: Page): Promise<void> => {
  await openSettings(page)
  await openPane(page, 'Biblioteca')
}

const importBackup = (page: Page, text: string) =>
  page
    .getByLabel('Importar una copia de Lecture XI')
    .setInputFiles({ name: 'copia.json', mimeType: 'application/json', buffer: Buffer.from(text) })

test.use({ viewport: { width: 1280, height: 860 } })

test.beforeEach(async ({ page }) => {
  await page.goto('/')
})

test('⚙ abre los ajustes y ✕ vuelve por donde se vino', async ({ page }) => {
  await importFile(page, 'sample.pdf')
  await expect(page.getByRole('article')).toHaveCount(1)

  await openSettings(page)
  expect(new URL(page.url()).hash).toBe('#/ajustes')
  await openPane(page, 'Biblioteca')
  await expect(page.getByText('1 documento · sin anotaciones')).toBeVisible()

  await page.getByRole('button', { name: 'Cerrar los ajustes' }).click()
  await expect(page.getByRole('article')).toHaveCount(1)
  expect(new URL(page.url()).hash).toBe('')
})

test('los ajustes cuentan documentos, anotaciones y espacio', async ({ page }) => {
  await openLibro(page)
  await highlight(page, 1)
  await highlight(page, 3, 'azul')
  await expect(shapes(page)).toHaveCount(2)

  await page.getByRole('button', { name: 'Volver a la biblioteca' }).click()
  await openStorage(page)

  await expect(
    page.getByText('1 documento · 2 anotaciones'),
  ).toBeVisible()

  // Y la fila del documento lleva su propio recuento junto al tamaño.
  await openPane(page, 'Biblioteca')
  await expect(page.getByText(/^[\d.,]+ kB · 2 anotaciones$/)).toBeVisible()
})

test('quitar un documento desde los ajustes lo saca de la biblioteca', async ({ page }) => {
  await importFile(page, 'sample.pdf')
  await expect(page.getByRole('article')).toHaveCount(1)
  await openSettings(page)
  await openPane(page, 'Biblioteca')

  await page.getByRole('button', { name: 'Eliminar sample' }).click()
  const dialog = page.getByRole('alertdialog')
  await dialog.getByRole('button', { name: 'Eliminar' }).click()
  await dialog.getByRole('button', { name: 'Sí, eliminar' }).click()

  await expect(page.getByText('Todavía no has añadido ningún PDF')).toBeVisible()
  await page.getByRole('button', { name: 'Cerrar los ajustes' }).click()
  await expect(page.getByRole('article')).toHaveCount(0)
})

test('el tema se cambia desde los ajustes y aguanta la recarga', async ({ page }) => {
  await openSettings(page)
  await page.getByRole('radio', { name: 'Oscuro' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')

  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
})

test('exportar todo saca un JSON con las anotaciones y sin los PDFs', async ({ page }) => {
  await openLibro(page)
  const quote = await highlight(page, 1)
  await expect(shapes(page)).toHaveCount(1)

  await page.getByRole('button', { name: 'Volver a la biblioteca' }).click()
  await openStorage(page)

  const file = await grab(page, () => page.getByRole('button', { name: 'Exportar todo' }).click())
  expect(file.name).toMatch(/^Lecture XI .*\.json$/)

  const backup = JSON.parse(file.text)
  expect(backup.format).toBe('lecture-xi/1')
  expect(backup.documents).toHaveLength(1)
  expect(backup.annotations).toHaveLength(1)
  expect(backup.annotations[0].quote).toBe(quote)
  // El blob no viaja: sería la biblioteca entera en base64.
  expect(backup.documents[0].blob).toBeUndefined()
  expect(backup.documents[0].title).toBe('libro')
})

test('tras borrar los datos, importar la copia reasocia por nombre y tamaño', async ({ page }) => {
  await openLibro(page)
  const quote = await highlight(page, 1)
  await expect(shapes(page)).toHaveCount(1)

  await page.getByRole('button', { name: 'Volver a la biblioteca' }).click()
  await openStorage(page)
  const file = await grab(page, () => page.getByRole('button', { name: 'Exportar todo' }).click())

  // Borrón y cuenta nueva: el PDF vuelve a entrar con otro id.
  await page.getByRole('button', { name: 'Borrar todos los datos' }).click()
  await page.getByRole('button', { name: 'Confirmar borrar todos los datos' }).click()
  await openPane(page, 'Biblioteca')
  await expect(page.getByText('Todavía no has añadido ningún PDF')).toBeVisible()

  await page.getByRole('button', { name: 'Cerrar los ajustes' }).click()
  await importFile(page, 'libro.pdf')
  await expect(page.getByRole('article')).toHaveCount(1)

  await openStorage(page)
  await importBackup(page, file.text)
  await expect(page.getByText('1 nuevas')).toBeVisible()

  // Y el subrayado vuelve a aparecer sobre la página.
  await page.getByRole('button', { name: 'Cerrar los ajustes' }).click()
  await page.getByRole('link', { name: 'Abrir libro' }).click()
  await expect(shapes(page)).toHaveCount(1)
  await expect(page.getByRole('heading', { name: 'Anotaciones' })).toBeVisible()
  await expect(page.locator('[data-annotations-ui]').last().getByText(quote)).toBeVisible()
})

test('una copia cuyo documento no está aquí lo dice por su nombre', async ({ page }) => {
  await openLibro(page)
  await highlight(page, 1)
  await expect(shapes(page)).toHaveCount(1)

  await page.getByRole('button', { name: 'Volver a la biblioteca' }).click()
  await openStorage(page)
  const file = await grab(page, () => page.getByRole('button', { name: 'Exportar todo' }).click())

  await page.getByRole('button', { name: 'Borrar todos los datos' }).click()
  await page.getByRole('button', { name: 'Confirmar borrar todos los datos' }).click()
  await openPane(page, 'Biblioteca')
  await expect(page.getByText('Todavía no has añadido ningún PDF')).toBeVisible()

  await openPane(page, 'Biblioteca')
  await importBackup(page, file.text)
  await expect(page.getByText(/1 sin documento en esta biblioteca \(libro\)/)).toBeVisible()
})

test('importar dos veces la misma copia no duplica nada', async ({ page }) => {
  await openLibro(page)
  await highlight(page, 1)
  await expect(shapes(page)).toHaveCount(1)

  await page.getByRole('button', { name: 'Volver a la biblioteca' }).click()
  await openStorage(page)
  const file = await grab(page, () => page.getByRole('button', { name: 'Exportar todo' }).click())

  await importBackup(page, file.text)
  await expect(page.getByText('1 sin cambios')).toBeVisible()
  await expect(page.getByText('1 documento · 1 anotación')).toBeVisible()
})

test('un JSON que no es de Lecture XI se rechaza con un mensaje claro', async ({ page }) => {
  await openStorage(page)

  await importBackup(page, JSON.stringify({ hola: 'mundo' }))
  await expect(page.getByRole('alert')).toContainText('no es una copia de Lecture XI')

  await importBackup(page, 'esto no es json')
  await expect(page.getByRole('alert')).toContainText('no es JSON válido')
})

test('las anotaciones mal formadas de una copia se cuentan y no entran', async ({ page }) => {
  await openLibro(page)
  await highlight(page, 1)
  await page.getByRole('button', { name: 'Volver a la biblioteca' }).click()
  await openStorage(page)

  const file = await grab(page, () => page.getByRole('button', { name: 'Exportar todo' }).click())
  const backup = JSON.parse(file.text)
  backup.annotations.push({ id: 'rota', docId: backup.documents[0].id, page: 'no es un número' })

  await importBackup(page, JSON.stringify(backup))
  await expect(page.getByText('1 registros del archivo estaban mal formados')).toBeVisible()
})

test('el panel del lector exporta el documento a Markdown y a JSON', async ({ page }) => {
  await openLibro(page)
  const quote = await highlight(page, 1)
  await expect(shapes(page)).toHaveCount(1)
  await page.getByRole('button', { name: 'Anotaciones', exact: true }).click()

  const md = await grab(page, async () => {
    await page.getByRole('button', { name: 'Exportar' }).click()
    await page.getByRole('menuitem', { name: /Markdown/ }).click()
  })
  expect(md.name).toBe('libro.md')
  expect(md.text).toContain('# libro')
  expect(md.text).toContain('## Página 1')
  expect(md.text).toContain(`> ${quote}`)

  const json = await grab(page, async () => {
    await page.getByRole('button', { name: 'Exportar' }).click()
    await page.getByRole('menuitem', { name: /JSON/ }).click()
  })
  expect(json.name).toBe('libro.json')
  expect(JSON.parse(json.text).annotations[0].quote).toBe(quote)
})

test('sin anotaciones, «Exportar» está apagado y no abre menú', async ({ page }) => {
  await openLibro(page)
  await page.getByRole('button', { name: 'Anotaciones', exact: true }).click()
  await expect(page.getByText('Aún no hay subrayados')).toBeVisible()

  const button = page.getByRole('button', { name: 'Exportar' })
  await expect(button).toBeDisabled()
  await expect(page.getByRole('menu')).toHaveCount(0)
})

test('soltar una copia JSON en la biblioteca manda a Ajustes en vez de decir «no es un PDF»', async ({
  page,
}) => {
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({ name: 'copia.json', mimeType: 'application/json', buffer: Buffer.from('{}') })

  await expect(page.getByText('se importa desde Ajustes')).toBeVisible()
})

test('cursor y ayuda de lectura se eligen en ajustes y se aplican en el lector', async ({
  page,
}) => {
  await openSettings(page)
  await page.getByRole('radiogroup', { name: 'Ayuda de lectura' }).getByRole('radio', { name: 'Regla' }).click()
  await page.getByRole('radiogroup', { name: 'Puntero' }).getByRole('radio', { name: 'Contraste' }).click()
  await page.getByRole('switch', { name: 'Halo' }).click()
  await expect(page.getByRole('switch', { name: 'Halo' })).toHaveAttribute('aria-checked', 'true')

  // Aguanta la recarga, como el resto de preferencias.
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Ajustes' })).toBeVisible()
  await expect(
    page.getByRole('radiogroup', { name: 'Puntero' }).getByRole('radio', { name: 'Contraste' }),
  ).toHaveAttribute('aria-checked', 'true')
  await page.getByRole('button', { name: 'Cerrar los ajustes' }).click()

  await openLibro(page)
  await expect(page.locator('[data-cursor="contrast"]')).toHaveCount(1)

  const span = page.locator('.pdf-page[data-page="1"] .textLayer span').nth(2)
  const box = (await span.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  const ruler = page.locator('[data-reading-aids] .reading-ruler')
  await expect(ruler).toBeVisible()
  await expect(page.locator('.pointer-halo')).toBeVisible()

  // La regla abraza el renglón que tiene el puntero.
  const band = (await ruler.boundingBox())!
  expect(band.y).toBeLessThanOrEqual(box.y)
  expect(band.y + band.height).toBeGreaterThanOrEqual(box.y + box.height)

  // L la apaga y la vuelve a encender.
  await page.keyboard.press('l')
  await expect(ruler).toBeHidden()
  await page.keyboard.press('l')
  await page.mouse.move(box.x + box.width / 2 + 1, box.y + box.height / 2)
  await expect(ruler).toBeVisible()
})
