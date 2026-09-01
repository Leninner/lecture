import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, type Page, test } from './harness'

const here = dirname(fileURLToPath(import.meta.url))
const fixture = (name: string) => join(here, 'fixtures', name)

const importFile = (page: Page, name: string) =>
  page.locator('input[type=file]').first().setInputFiles(fixture(name))

const cards = (page: Page) => page.getByRole('article')

/** Dos PDFs distintos con nombre propio, que es lo que hace falta para probar
 *  que una colección separa unos de otros. */
async function seed(page: Page): Promise<void> {
  await importFile(page, 'sample.pdf')
  await expect(cards(page)).toHaveCount(1)
  await importFile(page, 'libro.pdf')
  await expect(cards(page)).toHaveCount(2)
}

const newCollection = async (page: Page, name: string): Promise<void> => {
  await page.getByRole('button', { name: 'Nueva colección' }).click()
  const field = page.getByLabel('Nombre de la nueva colección')
  await field.fill(name)
  await field.press('Enter')
  await expect(page.getByRole('button', { name: new RegExp(`^${name}`) })).toBeVisible()
}

test.use({ viewport: { width: 1280, height: 860 } })

test.beforeEach(async ({ page }) => {
  await page.goto('/')
})

test('la barra lateral cuenta los libros por filtro y ninguno se pierde', async ({ page }) => {
  await seed(page)

  const sidebar = page.getByRole('navigation', { name: 'Filtros de la biblioteca' })
  await expect(sidebar.getByRole('button', { name: /^Todos los libros/ })).toContainText('2')
  await expect(sidebar.getByRole('button', { name: /^Sin empezar/ })).toContainText('2')
  await expect(sidebar.getByRole('button', { name: /^Favoritos/ })).toContainText('0')

  await sidebar.getByRole('button', { name: /^Sin empezar/ }).click()
  await expect(page.getByRole('heading', { name: 'Sin empezar' })).toBeVisible()
  await expect(cards(page)).toHaveCount(2)

  await sidebar.getByRole('button', { name: /^Favoritos/ }).click()
  await expect(cards(page)).toHaveCount(0)
  await expect(page.getByText('Aquí no hay ningún libro todavía')).toBeVisible()
})

test('marcar favorito desde la tarjeta lo mete en el filtro y aguanta la recarga', async ({
  page,
}) => {
  await seed(page)

  const card = cards(page).filter({ hasText: 'libro' })
  await card.hover()
  await card.getByRole('button', { name: 'Marcar libro como favorito' }).click()

  const sidebar = page.getByRole('navigation', { name: 'Filtros de la biblioteca' })
  await expect(sidebar.getByRole('button', { name: /^Favoritos/ })).toContainText('1')

  await page.reload()
  await sidebar.getByRole('button', { name: /^Favoritos/ }).click()
  await expect(cards(page)).toHaveCount(1)
  await expect(cards(page)).toContainText('libro')
})

test('un libro puede estar en dos colecciones a la vez', async ({ page }) => {
  await seed(page)
  await newCollection(page, 'Universidad')
  await newCollection(page, 'Por leer')

  // Al crearla queda abierta y vacía: se vuelve a «Todos» para elegir.
  await page.getByRole('button', { name: /^Todos los libros/ }).click()

  await cards(page).getByRole('button', { name: 'Seleccionar libro' }).click()
  await expect(page.getByRole('toolbar', { name: '1 seleccionado' })).toBeVisible()

  await page.getByRole('button', { name: 'Añadir a…' }).click()
  const dialog = page.getByRole('dialog', { name: 'Añadir a colección' })
  await dialog.getByRole('checkbox', { name: 'Universidad' }).click()
  await dialog.getByRole('checkbox', { name: 'Por leer' }).click()
  await expect(dialog.getByRole('checkbox', { name: 'Universidad' })).toBeChecked()
  await expect(dialog.getByRole('checkbox', { name: 'Por leer' })).toBeChecked()

  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: /^Universidad/ })).toContainText('1')
  await expect(page.getByRole('button', { name: /^Por leer/ })).toContainText('1')

  await page.getByRole('button', { name: /^Universidad/ }).click()
  await expect(cards(page)).toHaveCount(1)
  await expect(cards(page)).toContainText('libro')

  await page.getByRole('button', { name: /^Por leer/ }).click()
  await expect(cards(page)).toHaveCount(1)
  await expect(cards(page)).toContainText('libro')
})

test('la selección múltiple mete varios de una vez y Esc la deshace', async ({ page }) => {
  await seed(page)
  await newCollection(page, 'Universidad')
  await page.getByRole('button', { name: /^Todos los libros/ }).click()

  // Uno por la casilla y el otro con ⌘: los dos caminos suman a la misma
  // selección. Se nombran, porque el orden lo manda el último abierto.
  await cards(page).getByRole('button', { name: 'Seleccionar sample' }).click()
  await cards(page).filter({ hasText: 'libro' }).click({ modifiers: ['Meta'] })
  await expect(page.getByRole('toolbar', { name: '2 seleccionados' })).toBeVisible()

  await page.getByRole('button', { name: 'Añadir a…' }).click()
  await page
    .getByRole('dialog', { name: 'Añadir a colección' })
    .getByRole('checkbox', { name: 'Universidad' })
    .click()

  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('toolbar')).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^Universidad/ })).toContainText('2')
})

test('quitar de una colección no borra el libro', async ({ page }) => {
  await seed(page)
  await newCollection(page, 'Universidad')
  await page.getByRole('button', { name: /^Todos los libros/ }).click()

  await cards(page).getByRole('button', { name: 'Seleccionar libro' }).click()
  await page.getByRole('button', { name: 'Añadir a…' }).click()
  await page
    .getByRole('dialog', { name: 'Añadir a colección' })
    .getByRole('checkbox', { name: 'Universidad' })
    .click()
  await page.keyboard.press('Escape')

  await page.getByRole('button', { name: /^Universidad/ }).click()
  await expect(cards(page)).toHaveCount(1)

  await cards(page).getByRole('button', { name: 'Seleccionar libro' }).click()
  await page.getByRole('button', { name: 'Quitar de aquí' }).click()

  await expect(cards(page)).toHaveCount(0)
  await page.getByRole('button', { name: /^Todos los libros/ }).click()
  await expect(cards(page)).toHaveCount(2)
})

test('borrar la colección desde Ajustes deja los libros y devuelve a «Todos»', async ({ page }) => {
  await seed(page)
  await newCollection(page, 'Universidad')

  await page.getByRole('button', { name: 'Ajustes' }).click()
  await page.getByRole('tab', { name: 'Biblioteca' }).click()

  await page.getByRole('button', { name: 'Borrar la colección Universidad' }).click()
  await page.getByRole('button', { name: 'Confirmar borrar la colección Universidad' }).click()
  await expect(page.getByText('Todavía no hay colecciones')).toBeVisible()

  await page.getByRole('button', { name: 'Cerrar los ajustes' }).click()
  await expect(page.getByRole('heading', { name: 'Todos los libros' })).toBeVisible()
  await expect(cards(page)).toHaveCount(2)
})

test('la vista de lista enseña en qué colecciones está cada libro', async ({ page }) => {
  await seed(page)
  await newCollection(page, 'Universidad')
  await page.getByRole('button', { name: /^Todos los libros/ }).click()

  await cards(page).getByRole('button', { name: 'Seleccionar libro' }).click()
  await page.getByRole('button', { name: 'Añadir a…' }).click()
  await page
    .getByRole('dialog', { name: 'Añadir a colección' })
    .getByRole('checkbox', { name: 'Universidad' })
    .click()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')

  await page.getByRole('radio', { name: 'Lista' }).click()
  await expect(cards(page)).toHaveCount(0)
  const row = page.getByRole('link', { name: 'Abrir libro' })
  await expect(row).toContainText('Universidad')

  // Y la preferencia de vista sobrevive a la recarga.
  await page.reload()
  await expect(page.getByRole('radio', { name: 'Lista' })).toBeChecked()
})

test('la copia de seguridad se lleva las colecciones y las devuelve', async ({ page }) => {
  await seed(page)
  await newCollection(page, 'Universidad')
  await page.getByRole('button', { name: /^Todos los libros/ }).click()
  await cards(page).getByRole('button', { name: 'Seleccionar libro' }).click()
  await page.getByRole('button', { name: 'Añadir a…' }).click()
  await page
    .getByRole('dialog', { name: 'Añadir a colección' })
    .getByRole('checkbox', { name: 'Universidad' })
    .click()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')

  await page.getByRole('button', { name: 'Ajustes' }).click()
  await page.getByRole('tab', { name: 'Almacenamiento' }).click()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Exportar todo' }).click(),
  ])
  const text = await (await import('node:fs/promises')).readFile((await download.path())!, 'utf8')
  const backup = JSON.parse(text) as {
    collections: { name: string }[]
    collectionItems: unknown[]
  }
  expect(backup.collections.map((c) => c.name)).toEqual(['Universidad'])
  expect(backup.collectionItems).toHaveLength(1)

  // Borrón y cuenta nueva: al reimportar vuelven la colección y su contenido.
  await page.getByRole('button', { name: 'Borrar todos los datos' }).click()
  await page.getByRole('button', { name: 'Confirmar borrar todos los datos' }).click()
  await page.getByRole('button', { name: 'Cerrar los ajustes' }).click()
  await importFile(page, 'libro.pdf')
  await expect(cards(page)).toHaveCount(1)

  await page.getByRole('button', { name: 'Ajustes' }).click()
  await page.getByRole('tab', { name: 'Almacenamiento' }).click()
  await page
    .getByLabel('Importar una copia de Lecture XI')
    .setInputFiles({ name: 'copia.json', mimeType: 'application/json', buffer: Buffer.from(text) })

  await page.getByRole('button', { name: 'Cerrar los ajustes' }).click()
  await expect(page.getByRole('button', { name: /^Universidad/ })).toContainText('1')
})

/* ── Las tres formas de los ajustes ────────────────────────────────────── */

test.describe('los ajustes se rehacen para cada tamaño', () => {
  test('en escritorio son dos paneles y una sección a la vez', async ({ page }) => {
    await page.getByRole('button', { name: 'Ajustes' }).click()

    const rail = page.getByRole('tablist', { name: 'Secciones de ajustes' })
    await expect(rail.getByRole('tab', { name: 'Apariencia' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    // Solo se ve la sección abierta: lo de almacenamiento no está por ahí suelto.
    await expect(page.getByText('todo en este dispositivo')).toHaveCount(0)
    await expect(page.getByRole('radio', { name: 'Sistema' })).toBeVisible()

    await rail.getByRole('tab', { name: 'Almacenamiento' }).click()
    await expect(page.getByText('todo en este dispositivo')).toBeVisible()
    await expect(page.getByRole('radio', { name: 'Sistema' })).toHaveCount(0)
  })

  test('en tablet las secciones son pestañas sobre una sola columna', async ({ page }) => {
    await page.setViewportSize({ width: 834, height: 1112 })
    await page.getByRole('button', { name: 'Ajustes' }).click()

    // Sin raíl lateral: no cabe sin apretar el contenido.
    await expect(page.getByRole('tablist', { name: 'Secciones de ajustes' })).toBeVisible()
    await expect(page.getByRole('radio', { name: 'Oscuro' })).toBeVisible()

    await page.getByRole('tab', { name: 'Traducción' }).click()
    await expect(page.getByLabel('Traducir a')).toBeVisible()
    await expect(page.getByRole('radio', { name: 'Oscuro' })).toHaveCount(0)
  })

  test('en el teléfono es un índice en el que se entra y se sale', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.getByRole('button', { name: 'Ajustes' }).click()

    const index = page.getByRole('navigation', { name: 'Secciones de ajustes' })
    await expect(index).toBeVisible()
    await expect(page.getByRole('radio', { name: 'Oscuro' })).toHaveCount(0)

    await index.getByRole('button', { name: 'Apariencia' }).click()
    await expect(page.getByRole('heading', { name: 'Apariencia' })).toBeVisible()
    const dark = page.getByRole('radio', { name: 'Oscuro' })
    await expect(dark).toBeVisible()

    // Todas las filas se pueden tocar: 44 px es el mínimo cómodo.
    const box = (await dark.boundingBox())!
    expect(box.height).toBeGreaterThanOrEqual(44)

    await dark.click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')

    await page.getByRole('button', { name: 'Ajustes', exact: true }).click()
    await expect(index).toBeVisible()
  })
})

test('en el teléfono los filtros son píldoras y filtran igual', async ({ page }) => {
  await seed(page)
  await page.setViewportSize({ width: 390, height: 844 })

  const chips = page.getByRole('navigation', { name: 'Filtros de la biblioteca' })
  await expect(chips.getByRole('button', { name: /^Todos/ })).toBeVisible()

  // La barra lateral no existe aquí: se lleva media pantalla.
  await expect(page.getByRole('button', { name: 'Nueva colección' })).toHaveCount(0)

  const box = (await chips.getByRole('button', { name: /^Todos/ }).boundingBox())!
  expect(box.height).toBeGreaterThanOrEqual(44)

  await chips.getByRole('button', { name: /^Sin empezar/ }).click()
  await expect(cards(page)).toHaveCount(2)
  await chips.getByRole('button', { name: /^Favoritos/ }).click()
  await expect(cards(page)).toHaveCount(0)
})

test('la paleta es otra preferencia que el tema y las cuatro combinaciones aguantan', async ({
  page,
}) => {
  const html = page.locator('html')
  await expect(html).toHaveAttribute('data-palette', 'papel')

  await page.getByRole('button', { name: 'Ajustes' }).click()
  await page.getByRole('radio', { name: 'Nieve' }).click()
  await expect(html).toHaveAttribute('data-palette', 'nieve')
  // Cambiar la paleta no toca el tema.
  await expect(html).toHaveAttribute('data-theme', 'light')

  await page.getByRole('radio', { name: 'Oscuro' }).click()
  await expect(html).toHaveAttribute('data-theme', 'dark')
  await expect(html).toHaveAttribute('data-palette', 'nieve')

  // Y las dos sobreviven a la recarga, resueltas antes del primer pintado.
  await page.reload()
  await expect(html).toHaveAttribute('data-theme', 'dark')
  await expect(html).toHaveAttribute('data-palette', 'nieve')

  await page.getByRole('radio', { name: 'Papel' }).click()
  await expect(html).toHaveAttribute('data-palette', 'papel')
  await expect(html).toHaveAttribute('data-theme', 'dark')
})

test('«Nieve» devuelve los grises fríos de antes sin tocar el verde', async ({ page }) => {
  const token = (name: string) =>
    page.evaluate(
      (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(),
      name,
    )

  expect(await token('--c-canvas')).toBe('#f0ede7')

  await page.getByRole('button', { name: 'Ajustes' }).click()
  await page.getByRole('radio', { name: 'Nieve' }).click()

  expect(await token('--c-canvas')).toBe('#fafafa')
  expect(await token('--c-text-3')).toBe('#8e8e93')
  // El verde y los cinco subrayados son los mismos en las dos paletas.
  expect(await token('--c-accent')).toBe('#1e9e5a')
  expect(await token('--hl-1')).toBe('#ffe066')
})

test('el panel de apariencia cabe en pantalla estando al pie de la columna', async ({ page }) => {
  await seed(page)

  await page.getByRole('button', { name: 'Apariencia' }).click()
  const panel = page.getByRole('dialog', { name: 'Apariencia' })
  await expect(panel).toBeVisible()

  // Abre hacia arriba: debajo del botón no queda sitio y se saldría.
  const box = (await panel.boundingBox())!
  const view = page.viewportSize()!
  expect(box.y).toBeGreaterThan(0)
  expect(box.y + box.height).toBeLessThanOrEqual(view.height)

  await page.getByRole('radio', { name: 'Oscuro' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
})

test('la zona de arrastre sigue a la vista con libros dentro y no se estira', async ({ page }) => {
  await page.setViewportSize({ width: 1800, height: 1000 })
  await seed(page)

  // Es la única pista de que se puede soltar un PDF encima, así que no
  // desaparece al llenarse la biblioteca.
  const zone = page.getByRole('button', { name: /Arrastra tu PDF aquí/ })
  await expect(zone).toBeVisible()

  // Y el contenido va en columna: en una pantalla ancha ni la zona ni las
  // portadas pueden desbordarse a lo largo.
  const box = (await zone.boundingBox())!
  expect(box.width).toBeLessThanOrEqual(1000)

  const cover = (await cards(page).first().locator('img').boundingBox())!
  expect(cover.height).toBeGreaterThan(cover.width)
})

test('con el panel lleno la página no gana una segunda barra de scroll', async ({ page }) => {
  // Bastantes libros para que las portadas no quepan en el panel: es el caso
  // en el que se veían dos barras, la del panel y la de la propia página.
  await page.setViewportSize({ width: 1280, height: 700 })
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles(
      ['sample.pdf', 'libro.pdf', 'informe.pdf', 'contrato.pdf', 'escaneado.pdf'].map(fixture),
    )
  await expect(cards(page)).toHaveCount(5)

  const scroll = await page.evaluate(() => {
    const doc = document.documentElement
    const main = document.querySelector('main')!
    return {
      panel: main.scrollHeight - main.clientHeight,
      page: doc.scrollHeight - doc.clientHeight,
    }
  })

  // El panel sí desborda —si no, la prueba no estaría midiendo nada—, pero
  // eso se queda dentro: la ventana no scrollea.
  expect(scroll.panel).toBeGreaterThan(120)
  expect(scroll.page).toBe(0)
})
