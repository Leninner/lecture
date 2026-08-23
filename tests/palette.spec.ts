import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, type Page, test } from '@playwright/test'

const here = dirname(fileURLToPath(import.meta.url))
const fixture = (name: string) => join(here, 'fixtures', name)

const load = (page: Page, names: string[]) =>
  page.locator('input[type=file]').first().setInputFiles(names.map(fixture))

const palette = (page: Page) => page.getByRole('dialog', { name: 'Paleta de comandos' })
const field = (page: Page) => page.getByLabel('Busca un documento o una acción')
/** Siempre dentro del diálogo: fuera hay botones que se llaman igual —«Quitar
 *  libro», «Ir a la página 4» de las miniaturas—. */
const option = (page: Page, name: string | RegExp) =>
  palette(page).getByRole('button', { name })

const open = async (page: Page): Promise<void> => {
  await page.keyboard.press('ControlOrMeta+k')
  await expect(palette(page)).toBeVisible()
}

test.use({ viewport: { width: 1280, height: 860 } })

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  // No se puede pulsar ⌘K antes de que la app monte sus escuchas.
  await expect(page.getByRole('banner')).toBeVisible()
})

test('⌘K abre la paleta, filtra y Esc la cierra', async ({ page }) => {
  await load(page, ['libro.pdf', 'informe.pdf'])
  await expect(page.getByRole('article')).toHaveCount(2)

  await open(page)
  await expect(option(page, 'libro')).toBeVisible()
  await expect(option(page, 'informe')).toBeVisible()

  await field(page).fill('informe')
  await expect(option(page, 'libro')).toHaveCount(0)
  await expect(option(page, 'informe')).toBeVisible()

  await field(page).press('Escape')
  await expect(palette(page)).toHaveCount(0)
})

test('la paleta ignora tildes, como el resto de la app', async ({ page }) => {
  await open(page)
  // En la lista pone «Apariencia» y «Tema: sistema».
  await field(page).fill('APARIENCIA')
  await expect(option(page, 'Tema: oscuro')).toBeVisible()
})

test('Enter sobre un documento lo abre en el lector', async ({ page }) => {
  await load(page, ['libro.pdf'])
  await expect(page.getByRole('article')).toHaveCount(1)

  await open(page)
  await field(page).fill('libro')
  await field(page).press('Enter')

  await expect(page.getByLabel('Página actual')).toHaveValue('1')
  await expect(palette(page)).toHaveCount(0)
})

test('las flechas mueven la selección y Enter ejecuta lo elegido', async ({ page }) => {
  await open(page)
  await field(page).fill('tema')

  // Tres comandos de tema: claro, oscuro y sistema.
  await field(page).press('ArrowDown')
  await field(page).press('ArrowDown')
  await expect(option(page, 'Tema: sistema')).toHaveAttribute('data-at', 'true')

  // La lista da la vuelta por los dos lados.
  await field(page).press('ArrowDown')
  await expect(option(page, 'Tema: claro')).toHaveAttribute('data-at', 'true')
  await field(page).press('ArrowUp')
  await expect(option(page, 'Tema: sistema')).toHaveAttribute('data-at', 'true')

  await field(page).press('ArrowDown')
  await field(page).press('ArrowDown')
  await expect(option(page, 'Tema: oscuro')).toHaveAttribute('data-at', 'true')
  await field(page).press('Enter')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
})

test('la paleta lleva a los ajustes y vuelve', async ({ page }) => {
  await open(page)
  await field(page).fill('ajustes')
  await field(page).press('Enter')
  await expect(page.getByRole('heading', { name: 'Ajustes' })).toBeVisible()

  await open(page)
  await field(page).fill('biblioteca')
  await field(page).press('Enter')
  expect(new URL(page.url()).hash).toBe('')
})

test('dentro del lector, escribir un número ofrece ir a esa página', async ({ page }) => {
  await load(page, ['libro.pdf'])
  await page.getByRole('link', { name: 'Abrir libro' }).click()
  await expect(page.getByLabel('Página actual')).toHaveValue('1')

  await open(page)
  await field(page).fill('4')
  await expect(option(page, 'Ir a la página 4')).toBeVisible()
  await field(page).press('Enter')

  await expect(page.getByLabel('Página actual')).toHaveValue('4')

  // Fuera de rango no se ofrece: el documento tiene 6 páginas.
  await open(page)
  await field(page).fill('99')
  await expect(option(page, /Ir a la página/)).toHaveCount(0)
})

test('los comandos del lector no existen en la biblioteca', async ({ page }) => {
  await open(page)
  await field(page).fill('buscar en el documento')
  await expect(page.getByText('Nada que hacer con eso.')).toBeVisible()
})

test('con la paleta abierta, los atajos del lector se callan', async ({ page }) => {
  await load(page, ['libro.pdf'])
  await page.getByRole('link', { name: 'Abrir libro' }).click()
  await expect(page.getByLabel('Página actual')).toHaveValue('1')
  await expect(page.getByRole('heading', { name: 'Anotaciones' })).toHaveCount(0)

  await open(page)
  // ⌘J no debe abrir el panel por detrás de la paleta.
  await page.keyboard.press('ControlOrMeta+j')
  await expect(page.getByRole('heading', { name: 'Anotaciones' })).toHaveCount(0)

  // Y en cuanto se cierra, vuelve a funcionar.
  await field(page).press('Escape')
  await expect(palette(page)).toHaveCount(0)
  await page.keyboard.press('ControlOrMeta+j')
  await expect(page.getByRole('heading', { name: 'Anotaciones' })).toBeVisible()
})

test('la paleta exporta el documento abierto a Markdown', async ({ page }) => {
  await load(page, ['libro.pdf'])
  await page.getByRole('link', { name: 'Abrir libro' }).click()
  await expect(page.locator('canvas.pdf-canvas').first()).toBeVisible()

  await open(page)
  await field(page).fill('markdown')
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    field(page).press('Enter'),
  ])
  expect(download.suggestedFilename()).toBe('libro.md')
})
