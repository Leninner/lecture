import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, type Page, test } from './harness'

const here = dirname(fileURLToPath(import.meta.url))

// La cámara falsa solo existe en Chromium: ahí se comprueba que el runtime y el
// modelo cargan desde el propio origen y que el bucle arranca sin errores. Los
// gestos en sí los cubren las unitarias con manos inventadas.
test.skip(({ browserName }) => browserName !== 'chromium', 'cámara falsa solo en Chromium')
test.use({
  permissions: ['camera'],
  launchOptions: {
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  },
})

async function openLibro(page: Page): Promise<void> {
  await page.locator('input[type=file]').first().setInputFiles(join(here, 'fixtures', 'libro.pdf'))
  await page.getByRole('link', { name: 'Abrir libro' }).click()
  await expect(page.locator('canvas.pdf-canvas').first()).toBeVisible()
}

test('G sin señas grabadas abre la bienvenida, la cámara carga y Escape la cierra', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))

  await page.goto('/')
  await openLibro(page)
  const button = page.getByRole('button', { name: 'Leer con señas' })
  await expect(button).toHaveAttribute('aria-pressed', 'false')

  await page.keyboard.press('g')
  const dialog = page.getByRole('dialog', { name: 'Leer con señas' })
  await expect(dialog).toBeVisible()
  // La cámara falsa no tiene mano: llegar aquí es que el modelo corrió.
  await expect(dialog.getByText('Muestra la mano a la cámara')).toBeVisible({ timeout: 30_000 })

  await dialog.getByRole('button', { name: 'Continuar' }).click()
  await expect(dialog.getByRole('heading', { name: 'nvim en un minuto' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Continuar' }).click()
  await expect(dialog.getByRole('button', { name: 'Grabar J' })).toBeVisible()
  await expect(dialog.getByRole('heading', { name: 'Tu J' })).toBeVisible()
  // Sin letras grabadas no se puede seguir.
  await expect(dialog.getByRole('button', { name: 'Continuar' })).toBeDisabled()

  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(button).toHaveAttribute('aria-pressed', 'false')
  expect(errors).toEqual([])
})

test('sin permiso de cámara lo dice', async ({ browser }) => {
  const context = await browser.newContext({ permissions: [] })
  const page = await context.newPage()
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException('denied', 'NotAllowedError'))
  })
  await page.goto('/')
  await openLibro(page)
  await page.getByRole('button', { name: 'Leer con señas' }).click()
  await expect(page.getByText(/No hay permiso para usar la cámara/)).toBeVisible()
  await context.close()
})

test('la chuleta aparece al pie de las anotaciones solo con las señas encendidas', async ({ page }) => {
  await page.addInitScript(() => {
    // Ejemplos de mentira con el largo del motor actual (FEATURE_LENGTH).
    const row = (seed: number) => Array.from({ length: 104 }, (_, i) => Math.round(Math.sin(seed + i) * 1000) / 1000)
    const samples: Record<string, number[][]> = {}
    ;['j', 'k', 'd', 'u', 'w', 'b', 'v', 'm', 'rest'].forEach((label, n) => {
      samples[label] = Array.from({ length: 30 }, (_, i) => row(n * 10 + i * 0.01))
    })
    localStorage.setItem('lecture-xi.signs', JSON.stringify({ samples, snapshots: {} }))
  })
  await page.goto('/')
  await openLibro(page)
  await page.keyboard.press('ControlOrMeta+j')
  const help = page.getByRole('region', { name: 'Señas' })
  await expect(page.getByRole('heading', { name: 'Anotaciones' })).toBeVisible()
  await expect(help).toHaveCount(0)

  await page.keyboard.press('g')
  await expect(help).toBeVisible()
  await expect(help.getByRole('img', { name: 'Seña de la letra V en LSEC' })).toBeVisible()
  await expect(help.getByText('Media pantalla abajo')).toBeVisible()

  // Plegada se queda plegada.
  await help.getByRole('button', { name: /Señas/ }).click()
  await expect(help.getByText('Media pantalla abajo')).toHaveCount(0)

  await page.keyboard.press('g')
  await expect(help).toHaveCount(0)
})

test('las anotaciones se pliegan como las señas, y se recuerda', async ({ page }) => {
  await page.addInitScript(() => {
    const row = (seed: number) => Array.from({ length: 104 }, (_, i) => Math.round(Math.sin(seed + i) * 1000) / 1000)
    const samples: Record<string, number[][]> = {}
    ;['j', 'k', 'd', 'u', 'w', 'b', 'v', 'm', 'rest'].forEach((label, n) => {
      samples[label] = Array.from({ length: 30 }, (_, i) => row(n * 10 + i * 0.01))
    })
    localStorage.setItem('lecture-xi.signs', JSON.stringify({ samples, snapshots: {} }))
  })
  await page.goto('/')
  await openLibro(page)
  await page.keyboard.press('ControlOrMeta+j')
  await page.keyboard.press('g')
  const filter = page.getByRole('textbox', { name: 'Filtrar anotaciones' })
  const toggle = page.getByRole('button', { name: /(Plegar|Desplegar) anotaciones/ })
  await expect(filter).toBeVisible()

  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(filter).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Señas' }).getByText('Media pantalla abajo')).toBeVisible()

  await page.reload()
  await expect(page.locator('canvas.pdf-canvas').first()).toBeVisible()
  // El panel también se recuerda abierto; si no lo está, se abre.
  const collapsed = page.getByRole('button', { name: 'Desplegar anotaciones' })
  if ((await collapsed.count()) === 0) await page.keyboard.press('ControlOrMeta+j')
  await expect(page.getByRole('button', { name: 'Desplegar anotaciones' })).toHaveAttribute('aria-expanded', 'false')
})

test('modo visual: V entra, W extiende por palabras, M resalta y sale', async ({ page }) => {
  await page.addInitScript(() => {
    const row = (seed: number) => Array.from({ length: 104 }, (_, i) => Math.round(Math.sin(seed + i) * 1000) / 1000)
    const samples: Record<string, number[][]> = {}
    ;['j', 'k', 'd', 'u', 'w', 'b', 'v', 'm', 'rest'].forEach((label, n) => {
      samples[label] = Array.from({ length: 30 }, (_, i) => row(n * 10 + i * 0.01))
    })
    localStorage.setItem('lecture-xi.signs', JSON.stringify({ samples, snapshots: {} }))
  })
  await page.goto('/')
  await openLibro(page)
  await page.keyboard.press('g')
  await expect(page.getByText('Muestra la mano a la cámara')).toBeVisible({ timeout: 30_000 })

  const sign = (key: string) => page.evaluate((k) => window.dispatchEvent(new CustomEvent('lecture:sign', { detail: k })), key)
  const selected = () => page.evaluate(() => window.getSelection()?.toString().trim() ?? '')

  // El ratón sobre el primer renglón del texto: ahí empieza la selección.
  const line = page.getByText('El invierno llegó a la costa', { exact: false }).first()
  const box = (await line.boundingBox())!
  await page.mouse.move(box.x + 4, box.y + box.height / 2)

  await sign('v')
  await expect(page.getByText('-- VISUAL --').first()).toBeVisible()
  const first = await selected()
  expect(first.length).toBeGreaterThan(0)

  await sign('w')
  await sign('w')
  const longer = await selected()
  expect(longer.length).toBeGreaterThan(first.length)
  expect(longer.split(/\s+/).length).toBe(3)

  await sign('b')
  expect((await selected()).split(/\s+/).length).toBe(2)

  await sign('m')
  await expect(page.getByText('Selección resaltada')).toBeVisible()
  await expect(page.getByText('-- VISUAL --')).toHaveCount(0)
  expect(await selected()).toBe('')

  // J extiende un renglón; V otra vez cancela sin marcar.
  await sign('v')
  await expect(page.getByText('-- VISUAL --').first()).toBeVisible()
  const word = await selected()
  await sign('j')
  const lines = await selected()
  expect(lines.length).toBeGreaterThan(word.length + 20)
  await sign('v')
  await expect(page.getByText('-- VISUAL --')).toHaveCount(0)
})

test('bienvenida: nvim en un minuto y tutorial guiado con el teclado', async ({ page }) => {
  await page.addInitScript(() => {
    const row = (seed: number) => Array.from({ length: 104 }, (_, i) => Math.round(Math.sin(seed + i) * 1000) / 1000)
    const samples: Record<string, number[][]> = {}
    ;['j', 'k', 'd', 'u', 'w', 'b', 'v', 'm', 'rest'].forEach((label, n) => {
      samples[label] = Array.from({ length: 30 }, (_, i) => row(n * 10 + i * 0.01))
    })
    localStorage.setItem('lecture-xi.signs', JSON.stringify({ samples, snapshots: {} }))
  })
  await page.goto('/')
  await openLibro(page)
  await page.keyboard.press('ControlOrMeta+k')
  await page.keyboard.type('Volver a grabar las señas')
  await page.keyboard.press('Enter')

  const dialog = page.getByRole('dialog', { name: 'Leer con señas' })
  const next = dialog.getByRole('button', { name: 'Continuar' })
  await next.click()
  await expect(dialog.getByRole('heading', { name: 'nvim en un minuto' })).toBeVisible()
  await expect(dialog.getByRole('heading', { name: 'Visual' })).toBeVisible()
  await next.click()
  await next.click() // grabar: ya hay letras
  await dialog.getByRole('button', { name: 'Saltar' }).click()

  await expect(dialog.getByRole('heading', { name: 'Baja un renglón' })).toBeVisible()
  await expect(next).toBeDisabled()
  // Una letra que no toca no hace nada: solo avisa.
  await page.keyboard.press('w')
  await expect(dialog.getByText('Esa es la W · te pido la J')).toBeVisible()
  await expect(dialog.getByRole('heading', { name: 'Baja un renglón' })).toBeVisible()
  for (const key of ['j', 'k', 'v']) await page.keyboard.press(key)
  await expect(dialog.getByText('-- VISUAL --')).toBeVisible()
  for (const key of ['w', 'w', 'b', 'm']) await page.keyboard.press(key)
  await expect(dialog.getByRole('heading', { name: '¡Ya sabes nvim!' })).toBeVisible()
  await expect(dialog.getByText('NORMAL')).toBeVisible()

  await next.click()
  await expect(dialog.getByRole('button', { name: 'Empezar a leer' })).toBeVisible()
})
