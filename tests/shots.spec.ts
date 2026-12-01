import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, type Page, test } from './harness'

/** No es una prueba: deja capturas en .shots/ para revisar el diseño. No afirma
 *  nada, así que en CI no pinta nada —solo tarda—. La config además la deja
 *  fuera de firefox y webkit: tres navegadores se pisarían los mismos PNG. */
test.skip(!!process.env.CI, 'las capturas son para mirarlas, no para bloquear un merge')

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

  // Hover en la primera card: aparece el botón de eliminar.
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

/** Arrastra el ratón por un renglón de la capa de texto. */
/** Lo que hay que aguantar para que un arrastre marque texto en una pantalla
 *  táctil, con holgura sobre el `HOLD` de `useTouchSelect`. Con ratón el gesto
 *  es el mismo: apoyar, arrastrar, soltar. */
const HOLD = 420

/** Mantiene pulsado antes de arrastrar: en las capturas de móvil la selección
 *  la lleva la app, y sin la pulsación larga el arrastre sería scroll. */
async function selectSpan(page: Page, index: number): Promise<void> {
  const span = page.locator('.pdf-page[data-page="1"] .textLayer span').nth(index)
  await expect(span).toBeVisible()
  const box = (await span.boundingBox())!
  await page.mouse.move(box.x + 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.waitForTimeout(HOLD)
  await page.mouse.move(box.x + box.width - 2, box.y + box.height / 2, { steps: 12 })
  await page.mouse.up()
}

test('capturas de las anotaciones', async ({ page }) => {
  await page.goto('/')
  await load(page, ['libro.pdf'])
  await expect(page.getByRole('link', { name: 'Abrir libro' })).toBeVisible()
  await page.getByRole('link', { name: 'Abrir libro' }).click()
  await expect(page.getByLabel('Página actual')).toHaveValue('1')
  await expect(page.locator('canvas.pdf-canvas').first()).toBeVisible()
  await page.waitForTimeout(700)

  // 05 · panel vacío
  await page.getByRole('button', { name: 'Anotaciones', exact: true }).click()
  await expect(page.getByText('Aún no hay subrayados')).toBeVisible()
  await page.waitForTimeout(250)
  await page.screenshot({ path: shot('17-anotaciones-vacio') })

  // 03 · popover sobre la selección
  await selectSpan(page, 2)
  await expect(page.getByRole('toolbar', { name: 'Subrayar la selección' })).toBeVisible()
  await page.waitForTimeout(300)
  await page.screenshot({ path: shot('18-popover-subrayado') })

  // 02 · panel con anotaciones
  await page.getByRole('button', { name: 'Subrayar en verde' }).click()
  await selectSpan(page, 3)
  await page.getByRole('button', { name: 'Subrayar en amarillo' }).click()
  await selectSpan(page, 1)
  await page.getByRole('button', { name: 'Subrayar en azul' }).click()
  await expect(page.getByRole('button', { name: /Ir a la anotación/ })).toHaveCount(3)
  await page.waitForTimeout(300)
  await page.screenshot({ path: shot('19-anotaciones-claro') })

  await setTheme(page, 'Oscuro')
  await page.screenshot({ path: shot('20-anotaciones-oscuro') })
  await setTheme(page, 'Claro')

  // 04 · editor de nota
  await page.getByRole('button', { name: 'Añadir una nota' }).first().click()
  await page.getByLabel('Nota de la anotación').fill('Frase clave del capítulo. Recuperar para la reseña.')
  await page.waitForTimeout(250)
  await page.screenshot({ path: shot('21-nota') })
})

test('captura del PDF escaneado', async ({ page }) => {
  await page.goto('/')
  await load(page, ['escaneado.pdf'])
  await expect(page.getByRole('link', { name: 'Abrir escaneado' })).toBeVisible()
  await page.getByRole('link', { name: 'Abrir escaneado' }).click()
  await expect(page.locator('canvas.pdf-canvas').first()).toBeVisible()
  await page.waitForTimeout(600)

  const sheet = page.locator('.pdf-page[data-page="1"]')
  const box = (await sheet.boundingBox())!
  await page.mouse.move(box.x + 70, box.y + 110)
  await page.mouse.down()
  await page.mouse.move(box.x + 380, box.y + 176, { steps: 14 })
  await page.mouse.up()
  await expect(page.getByRole('toolbar', { name: 'Subrayar la selección' })).toBeVisible()
  await page.waitForTimeout(300)
  await page.screenshot({ path: shot('22-modo-area') })
})

test('capturas de los ajustes', async ({ page }) => {
  await page.goto('/')
  await seed(page)
  await page.getByRole('button', { name: 'Ajustes' }).click()
  await expect(page.getByRole('heading', { name: 'Ajustes' })).toBeVisible()
  await page.waitForTimeout(300)
  await page.screenshot({ path: shot('25-ajustes-claro') })

  await page.getByRole('radio', { name: 'Oscuro' }).click()
  await page.waitForTimeout(400)
  await page.screenshot({ path: shot('26-ajustes-oscuro') })
  await page.getByRole('radio', { name: 'Claro' }).click()
  await page.waitForTimeout(300)

  await page.getByRole('tab', { name: 'Almacenamiento' }).click()
  // Resumen de una importación con un documento que no está aquí.
  await page.getByLabel('Importar una copia de Lecture XI').setInputFiles({
    name: 'copia.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({
        format: 'lecture-xi/1',
        exportedAt: Date.now(),
        documents: [{ id: 'x', title: 'La estación de las contraventanas', fileName: 'x.pdf', byteSize: 1 }],
        annotations: [],
      }),
    ),
  })
  await expect(page.getByRole('status')).toBeVisible()
  await page.waitForTimeout(250)
  await page.screenshot({ path: shot('27-ajustes-importar') })
})

test('captura de la paleta de comandos', async ({ page }) => {
  await page.goto('/')
  await seed(page)
  await page.getByRole('link', { name: 'Abrir sample' }).click()
  await expect(page.getByLabel('Página actual')).toHaveValue('1')
  await page.waitForTimeout(500)

  await page.keyboard.press('ControlOrMeta+k')
  await expect(page.getByRole('dialog', { name: 'Paleta de comandos' })).toBeVisible()
  await page.waitForTimeout(300)
  await page.screenshot({ path: shot('28-paleta') })
})

test('captura del banner de instalación', async ({ page }) => {
  await page.goto('/')
  await seed(page)

  // Chromium solo dispara `beforeinstallprompt` con la app servida por HTTPS y
  // sin instalar: para la captura se simula el evento tal cual llega.
  await page.evaluate(() => {
    const event = new Event('beforeinstallprompt') as Event & Record<string, unknown>
    event.prompt = () => Promise.resolve()
    event.userChoice = Promise.resolve({ outcome: 'dismissed' })
    window.dispatchEvent(event)
  })
  await expect(page.getByText('Instala Lecture XI para acceso offline')).toBeVisible()
  await page.waitForTimeout(350)
  await page.screenshot({ path: shot('29-instalar') })
})

test('captura del menú de exportar', async ({ page }) => {
  await page.goto('/')
  await load(page, ['libro.pdf'])
  await expect(page.getByRole('link', { name: 'Abrir libro' })).toBeVisible()
  await page.getByRole('link', { name: 'Abrir libro' }).click()
  await expect(page.locator('canvas.pdf-canvas').first()).toBeVisible()
  await page.waitForTimeout(600)

  await page.getByRole('button', { name: 'Anotaciones', exact: true }).click()
  // El panel se lleva 312 px y el lienzo reajusta la escala con el retardo de
  // su `ResizeObserver`: si el papel se recoloca a media pulsación, el
  // arrastre acaba en otro renglón.
  await page.waitForTimeout(400)
  await selectSpan(page, 2)
  await page.getByRole('button', { name: 'Subrayar en verde' }).click()
  await page.getByRole('button', { name: 'Exportar' }).click()
  await expect(page.getByRole('menu')).toBeVisible()
  await page.waitForTimeout(250)
  await page.screenshot({ path: shot('30-exportar') })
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
  // El cajón se cierra por su fondo, y hay que pulsar a la derecha del propio
  // cajón: ocupa 264 de los 390 px de ancho.
  await page.mouse.click(350, 420)
  await expect(page.getByRole('button', { name: 'Ir a la página 1' })).toHaveCount(0)

  // 07 · bottom sheet de anotaciones
  await selectSpan(page, 1)
  await expect(page.getByRole('toolbar', { name: 'Subrayar la selección' })).toBeVisible()
  await page.getByRole('button', { name: 'Subrayar en verde' }).click()
  await selectSpan(page, 3)
  await page.getByRole('button', { name: 'Subrayar en amarillo' }).click()
  await page.getByRole('button', { name: 'Anotaciones', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Anotaciones' })).toBeVisible()
  await page.waitForTimeout(400)
  await page.screenshot({ path: shot('23-movil-anotaciones') })

  // La hoja tapa la cabecera: hay que cerrarla por su fondo para llegar al
  // control de tema, y volver a abrirla ya en oscuro.
  await page.mouse.click(195, 60)
  await expect(page.getByRole('dialog', { name: 'Anotaciones' })).toHaveCount(0)
  await setTheme(page, 'Oscuro')
  await page.getByRole('button', { name: 'Anotaciones', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Anotaciones' })).toBeVisible()
  await page.waitForTimeout(400)
  await page.screenshot({ path: shot('24-movil-anotaciones-oscuro') })

  // 06 en móvil: a pantalla completa, no un panel flotante.
  await page.mouse.click(195, 60)
  await expect(page.getByRole('dialog', { name: 'Anotaciones' })).toHaveCount(0)
  await setTheme(page, 'Claro')
  await page.getByRole('button', { name: 'Ajustes' }).click()
  await expect(page.getByRole('heading', { name: 'Ajustes' })).toBeVisible()
  await page.waitForTimeout(300)
  await page.screenshot({ path: shot('31-movil-ajustes'), fullPage: true })
  await context.close()
})
