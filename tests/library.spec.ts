import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, type Page, test } from './harness'

const here = dirname(fileURLToPath(import.meta.url))
const fixture = (name: string) => join(here, 'fixtures', name)

/** El input de la zona de arrastre; en vacío es el único que hay. */
const importFile = (page: Page, name: string) =>
  page.locator('input[type=file]').first().setInputFiles(fixture(name))

const cards = (page: Page) => page.getByRole('article')

test.beforeEach(async ({ page }) => {
  await page.goto('/')
})

test('el estado vacío invita a soltar un PDF y promete que nada sale del dispositivo', async ({
  page,
}) => {
  await expect(page.getByText('Arrastra tu PDF aquí')).toBeVisible()
  await expect(page.getByText(/no se sube a ningún sitio/i)).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Todos los libros' })).toHaveCount(0)
})

test('importa un PDF, extrae metadata y pinta la portada', async ({ page }) => {
  await importFile(page, 'sample.pdf')

  await expect(page.getByRole('heading', { name: 'Todos los libros' })).toBeVisible()
  await expect(cards(page)).toHaveCount(1)
  await expect(cards(page).getByText(/Sin abrir/)).toBeVisible()
  // La portada es un dataURL generado en local, no una URL remota.
  await expect(cards(page).locator('img')).toHaveAttribute('src', /^data:image\/(webp|jpeg)/)
})

test('los documentos siguen ahí tras recargar', async ({ page }) => {
  await importFile(page, 'sample.pdf')
  await expect(cards(page)).toHaveCount(1)

  await page.reload()
  await expect(cards(page)).toHaveCount(1)
})

test('el registro guardado lleva el modelo completo, listo para sync', async ({ page }) => {
  await importFile(page, 'sample.pdf')
  await expect(cards(page)).toHaveCount(1)

  // El tipo se declara aquí: al pasar por `evaluate`, TypeScript pierde la
  // firma de índice del registro y `record.id` dejaría de existir.
  const record = (await page.evaluate(async () => {
    const open = indexedDB.open('lecture-xi')
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      open.onsuccess = () => resolve(open.result)
      open.onerror = () => reject(open.error)
    })
    const rows = await new Promise<Record<string, unknown>[]>((resolve, reject) => {
      const request = db.transaction('documents', 'readonly').objectStore('documents').getAll()
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const doc = rows[0] as Record<string, unknown> & { blob: Blob }
    const { blob, ...rest } = doc
    return { ...rest, blobSize: blob.size, blobType: blob.type }
  })) as Record<string, unknown> & { blobSize: number; blobType: string }

  expect(record.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-/)
  expect(record.deviceId).toMatch(/^[0-9a-f]{8}-/)
  expect(record.deleted).toBe(false)
  expect(record.createdAt).toBeGreaterThan(0)
  expect(record.updatedAt).toBeGreaterThan(0)
  expect(record.pageCount).toBeGreaterThan(0)
  expect(record.hasTextLayer).toBe(true)
  expect(record.lastPage).toBe(1)
  expect(record.progress).toBe(0)
  expect(record.blobType).toBe('application/pdf')
  expect(record.blobSize).toBeGreaterThan(1000)
  expect(record.coverThumb).toMatch(/^data:image\//)
  expect(record.coverAspect).toBeGreaterThan(0)
})

test('pide la contraseña de un PDF protegido y distingue la incorrecta', async ({ page }) => {
  await importFile(page, 'locked.pdf')

  await expect(page.getByText('Este PDF está protegido con contraseña.')).toBeVisible()
  const field = page.getByLabel('Contraseña de locked.pdf')

  await field.fill('incorrecta')
  await page.getByRole('button', { name: 'Abrir' }).click()
  await expect(page.getByText('La contraseña no es correcta.')).toBeVisible()
  await expect(cards(page)).toHaveCount(0)

  await field.fill('1234')
  await page.getByRole('button', { name: 'Abrir' }).click()
  await expect(cards(page)).toHaveCount(1)
})

test('un PDF dañado da un error claro y se puede descartar', async ({ page }) => {
  await importFile(page, 'broken.pdf')

  await expect(page.getByText(/Parece dañado o no es un PDF válido/)).toBeVisible()
  await page.getByRole('button', { name: 'Descartar' }).click()
  await expect(page.getByText(/Parece dañado/)).toHaveCount(0)
  await expect(page.getByText('Arrastra tu PDF aquí')).toBeVisible()
})

test('un archivo que no es PDF se rechaza sin romper nada', async ({ page }) => {
  await importFile(page, 'notas.txt')

  await expect(page.getByText('No es un PDF.')).toBeVisible()
  await expect(cards(page)).toHaveCount(0)
})

test('soltar el archivo en cualquier punto de la ventana lo importa', async ({ page }) => {
  const data = readFileSync(fixture('sample.pdf')).toString('base64')

  await page.evaluate((base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
    const file = new File([bytes], 'soltado.pdf', { type: 'application/pdf' })
    const transfer = new DataTransfer()
    transfer.items.add(file)
    ;(window as unknown as { __dt: DataTransfer }).__dt = transfer
    window.dispatchEvent(new DragEvent('dragenter', { dataTransfer: transfer }))
  }, data)

  await expect(page.getByText('Suelta para añadirlo')).toBeVisible()

  await page.evaluate(() => {
    const transfer = (window as unknown as { __dt: DataTransfer }).__dt
    window.dispatchEvent(new DragEvent('drop', { dataTransfer: transfer, cancelable: true }))
  })

  await expect(cards(page)).toHaveCount(1)
})

test('quitar un documento pide confirmación y deja el registro en baja lógica', async ({ page }) => {
  await importFile(page, 'sample.pdf')
  await expect(cards(page)).toHaveCount(1)

  await cards(page).hover()
  await page.getByRole('button', { name: /^Eliminar / }).click()
  const dialog = page.getByRole('alertdialog')
  await expect(dialog).toContainText('También se borrarán sus anotaciones.')
  await dialog.getByRole('button', { name: 'Eliminar' }).click()
  // Dos pasos: tras el primero el libro sigue ahí.
  await expect(cards(page)).toHaveCount(1)
  await dialog.getByRole('button', { name: 'Sí, eliminar' }).click()

  await expect(cards(page)).toHaveCount(0)
  await expect(page.getByText('Arrastra tu PDF aquí')).toBeVisible()

  // Nunca se borra físicamente: el registro queda con deleted:true y sin blob.
  const rows = await page.evaluate(async () => {
    const open = indexedDB.open('lecture-xi')
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      open.onsuccess = () => resolve(open.result)
      open.onerror = () => reject(open.error)
    })
    return await new Promise<{ deleted: boolean; size: number }[]>((resolve, reject) => {
      const request = db.transaction('documents', 'readonly').objectStore('documents').getAll()
      request.onsuccess = () =>
        resolve(
          (request.result as { deleted: boolean; blob: Blob }[]).map((d) => ({
            deleted: d.deleted,
            size: d.blob.size,
          })),
        )
      request.onerror = () => reject(request.error)
    })
  })
  expect(rows).toHaveLength(1)
  expect(rows[0]!.deleted).toBe(true)
  expect(rows[0]!.size).toBe(0)
})

test('el tema se puede forzar y sobrevive a la recarga', async ({ page }) => {
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')

  await page.getByRole('button', { name: 'Apariencia' }).click()
  await page.getByRole('radio', { name: 'Oscuro' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')

  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
})

test('sigue al sistema mientras no se elija tema', async ({ browser }) => {
  const context = await browser.newContext({ colorScheme: 'dark' })
  const page = await context.newPage()
  await page.goto('/')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await context.close()
})

test('no hace ni una petición fuera del propio origen', async ({ page, baseURL }) => {
  const foreign: string[] = []
  page.on('request', (request) => {
    const url = request.url()
    if (!url.startsWith(baseURL!) && !url.startsWith('data:') && !url.startsWith('blob:')) {
      foreign.push(url)
    }
  })

  await page.reload()
  await importFile(page, 'sample.pdf')
  await expect(cards(page)).toHaveCount(1)

  expect(foreign).toEqual([])
})
