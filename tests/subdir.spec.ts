import { spawn, type ChildProcess } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from './harness'

const here = dirname(fileURLToPath(import.meta.url))
const fixture = (name: string) => join(here, 'fixtures', name)

// El servidor de `playwright.config.ts` sirve `dist/` desde la raíz. Este
// levanta *el mismo build* colgando de `/lecture-xi/`, que es lo que dice el README:
// no hace falta recompilar para cambiar de sitio. Se arranca aquí y no en la
// config para que no compita con el `pnpm build` del otro: cuando esto corre,
// `dist/` ya está.
// Un puerto por worker: con tres navegadores en paralelo, uno fijo se daría de
// bruces contra `--strictPort`.
const port = (): number => 4200 + test.info().workerIndex
const root = (): string => `http://localhost:${port()}/lecture-xi/`

let server: ChildProcess | null = null
let ROOT = ''

test.beforeAll(async () => {
  ROOT = root()
  server = spawn(
    'pnpm',
    ['exec', 'vite', 'preview', '--base', '/lecture-xi/', '--port', String(port()), '--strictPort'],
    { cwd: join(here, '..'), stdio: 'ignore' },
  )

  const deadline = Date.now() + 30_000
  for (;;) {
    try {
      const response = await fetch(ROOT)
      if (response.ok) return
    } catch {
      // Todavía no escucha.
    }
    if (Date.now() > deadline) throw new Error(`El preview de ${ROOT} no arrancó`)
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
})

test.afterAll(() => {
  server?.kill()
  server = null
})

test('el mismo build se sirve desde un subdirectorio sin recompilar', async ({ page }) => {
  const failed: string[] = []
  page.on('response', (response) => {
    if (response.status() >= 400) failed.push(`${response.status()} ${response.url()}`)
  })

  await page.goto(ROOT)
  await expect(page.getByText('Arrastra tu PDF aquí')).toBeVisible()

  // Los assets cuelgan del subdirectorio, no de la raíz.
  const scripts = await page.locator('script[src]').evaluateAll((nodes) =>
    nodes.map((node) => (node as HTMLScriptElement).src),
  )
  expect(scripts.every((src) => src.startsWith(`${ROOT}assets/`))).toBe(true)

  // Y el lector entero funciona: worker de pdf.js, fuentes base y capa de texto.
  await page.locator('input[type=file]').first().setInputFiles(fixture('libro.pdf'))
  await page.getByRole('link', { name: 'Abrir libro' }).click()
  await expect(page.locator('canvas.pdf-canvas').first()).toBeVisible()
  await expect(page.locator('.pdf-page[data-page="1"] .textLayer span').first()).toBeVisible()

  // La ruta va en el hash, así que sigue colgando del subdirectorio.
  expect(page.url().startsWith(`${ROOT}#/leer/`)).toBe(true)

  expect(failed).toEqual([])
})

test('el service worker se registra con el ámbito del subdirectorio', async ({ page }) => {
  await page.goto(ROOT)
  await expect(page.getByText('Arrastra tu PDF aquí')).toBeVisible()

  const scope = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready
    return registration.scope
  })
  expect(scope).toBe(ROOT)

  // El manifiesto va con rutas relativas: instalar desde aquí abre aquí.
  const manifest = (await (await fetch(`${ROOT}manifest.webmanifest`)).json()) as {
    start_url: string
    scope: string
  }
  expect(manifest.start_url).toBe('.')
  expect(manifest.scope).toBe('.')
})

test('los cmaps y las fuentes base se piden dentro del subdirectorio', async ({ page }) => {
  const asked: string[] = []
  page.on('request', (request) => {
    if (request.url().includes('/pdfjs/')) asked.push(request.url())
  })

  await page.goto(ROOT)
  await page.locator('input[type=file]').first().setInputFiles(fixture('informe.pdf'))
  await page.getByRole('link', { name: 'Abrir informe' }).click()
  await expect(page.locator('canvas.pdf-canvas').first()).toBeVisible()
  await page.waitForTimeout(500)

  // Los pide el worker de pdf.js, y allí dentro una ruta relativa contaría
  // desde `assets/`. Si alguna se cuela sin `/lecture-xi/`, es que se resolvió mal.
  expect(asked.length).toBeGreaterThan(0)
  expect(asked.filter((url) => !url.startsWith(`${ROOT}pdfjs/`))).toEqual([])
})
