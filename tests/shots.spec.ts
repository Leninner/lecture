import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, type Page, test } from '@playwright/test'

/** No es una prueba: deja capturas en .shots/ para revisar el diseño. */
const here = dirname(fileURLToPath(import.meta.url))
const fixture = (name: string) => join(here, 'fixtures', name)
const shot = (name: string) => join(here, '..', '.shots', `${name}.png`)

const load = (page: Page, names: string[]) =>
  page.locator('input[type=file]').first().setInputFiles(names.map(fixture))

const seed = async (page: Page) => {
  await load(page, ['sample.pdf', 'informe.pdf', 'contrato.pdf'])
  await expect(page.getByRole('article')).toHaveCount(3)
  await page.waitForTimeout(250)
}

const setTheme = async (page: Page, label: 'Claro' | 'Oscuro') => {
  await page.getByRole('button', { name: 'Apariencia' }).click()
  await page.getByRole('radio', { name: label }).click()
  await page.keyboard.press('Escape')
  // El cambio de tema anima 200 ms; capturar antes sale a medias.
  await page.waitForTimeout(400)
}

test.use({ viewport: { width: 1280, height: 860 } })

test('capturas de escritorio', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('Arrastra tu PDF aquí')).toBeVisible()
  await page.screenshot({ path: shot('01-vacio-claro') })

  await setTheme(page, 'Oscuro')
  await page.screenshot({ path: shot('02-vacio-oscuro') })
  await setTheme(page, 'Claro')

  await seed(page)
  await page.screenshot({ path: shot('03-biblioteca-claro'), fullPage: true })

  await setTheme(page, 'Oscuro')
  await page.screenshot({ path: shot('04-biblioteca-oscuro'), fullPage: true })
  await setTheme(page, 'Claro')

  await page.getByRole('button', { name: 'Apariencia' }).click()
  await expect(page.getByRole('dialog', { name: 'Apariencia' })).toBeVisible()
  await page.waitForTimeout(250)
  await page.screenshot({ path: shot('05-popover-tema') })
  await page.keyboard.press('Escape')

  // Hover en la primera card: aparece el botón de quitar.
  await page.getByRole('article').first().hover()
  await page.waitForTimeout(220)
  await page.screenshot({ path: shot('06-card-hover') })
})

test('capturas del lector', async ({ page }) => {
  await page.goto('/')
  await load(page, ['libro.pdf'])
  await expect(page.getByRole('link', { name: 'Abrir libro' })).toBeVisible()
  await page.getByRole('link', { name: 'Abrir libro' }).click()
  await expect(page.getByLabel('Página actual')).toHaveValue('1')
  await expect(page.locator('canvas.pdf-canvas').first()).toBeVisible()
  // Las miniaturas se pintan en cola, después de la página que se está leyendo.
  await page.waitForTimeout(900)
  await page.screenshot({ path: shot('10-lector-claro') })

  await setTheme(page, 'Oscuro')
  await page.screenshot({ path: shot('11-lector-oscuro') })
  await setTheme(page, 'Claro')

  await page.getByRole('radio', { name: 'Índice' }).click()
  await page.waitForTimeout(200)
  await page.screenshot({ path: shot('12-lector-indice') })

  await page.keyboard.press('ControlOrMeta+f')
  await page.getByLabel('Buscar en el documento').fill('contraventanas')
  await expect(page.getByText('1 de 2')).toBeVisible()
  await page.waitForTimeout(300)
  await page.screenshot({ path: shot('13-lector-busqueda') })
})

test('captura del lector con contraseña', async ({ page }) => {
  await page.goto('/')
  await load(page, ['locked.pdf'])
  await page.getByLabel('Contraseña de locked.pdf').fill('1234')
  await page.getByRole('button', { name: 'Abrir' }).click()
  await page.getByRole('link', { name: 'Abrir locked' }).click()
  await expect(page.getByRole('heading', { name: 'Documento protegido' })).toBeVisible()
  await page.waitForTimeout(250)
  await page.screenshot({ path: shot('14-lector-protegido') })
})

test('capturas de la cola de importación', async ({ page }) => {
  await page.goto('/')
  await load(page, ['locked.pdf', 'broken.pdf'])
  await expect(page.getByText('Este PDF está protegido con contraseña.')).toBeVisible()
  await expect(page.getByText(/Parece dañado/)).toBeVisible()
  await page.screenshot({ path: shot('07-cola-importacion') })
})

test('capturas de móvil', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 780 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  })
  const page = await context.newPage()
  await page.goto('/')
  await expect(page.getByText('Arrastra tu PDF aquí')).toBeVisible()
  await page.screenshot({ path: shot('08-movil-vacio') })

  await seed(page)
  await page.screenshot({ path: shot('09-movil-biblioteca'), fullPage: true })

  await load(page, ['libro.pdf'])
  await expect(page.getByRole('link', { name: 'Abrir libro' })).toBeVisible()
  await page.getByRole('link', { name: 'Abrir libro' }).click()
  await expect(page.locator('canvas.pdf-canvas').first()).toBeVisible()
  await page.waitForTimeout(500)
  await page.screenshot({ path: shot('15-movil-lector') })

  await page.getByRole('button', { name: 'Panel lateral' }).click()
  await page.waitForTimeout(700)
  await page.screenshot({ path: shot('16-movil-panel') })
  await context.close()
})
