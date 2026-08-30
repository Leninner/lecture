import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, type Page, test } from './harness'

const here = dirname(fileURLToPath(import.meta.url))
const fixture = (name: string) => join(here, 'fixtures', name)

const importFile = (page: Page, name: string) =>
  page.locator('input[type=file]').first().setInputFiles(fixture(name))

const pageField = (page: Page) => page.getByLabel('Página actual')
const shapes = (page: Page) => page.locator('svg [data-annotation] rect')
const cards = (page: Page) => page.getByRole('button', { name: /Ir a la anotación/ })
const popover = (page: Page) => page.getByRole('toolbar', { name: 'Subrayar la selección' })
/** El panel (o el sheet): buscar dentro evita chocar con el texto de la hoja. */
const panel = (page: Page) => page.locator('[data-annotations-ui]').last()

async function open(page: Page, file: string, title: string): Promise<void> {
  await importFile(page, file)
  await page.getByRole('link', { name: `Abrir ${title}` }).click()
  await expect(page.locator('canvas.pdf-canvas').first()).toBeVisible()
}

async function openLibro(page: Page): Promise<void> {
  await open(page, 'libro.pdf', 'libro')
  await expect(pageField(page)).toHaveValue('1')
}

/** Lo que hay que aguantar para que un arrastre marque texto en una pantalla
 *  táctil, con holgura sobre el `HOLD` de `useTouchSelect`. Con ratón el gesto
 *  es el mismo: apoyar, arrastrar, soltar. */
const HOLD = 420

/** Arrastra de punta a punta de un renglón de la capa de texto. Mantiene
 *  pulsado antes de arrastrar porque en una pantalla táctil la selección la
 *  lleva la app y no el navegador: sin la pulsación larga, ese mismo arrastre
 *  es scroll. En escritorio la espera no cambia nada. */
async function selectSpan(page: Page, index: number, pageNumber = 1): Promise<string> {
  const span = page.locator(`.pdf-page[data-page="${pageNumber}"] .textLayer span`).nth(index)
  await expect(span).toBeVisible()
  const box = (await span.boundingBox())!
  await page.mouse.move(box.x + 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.waitForTimeout(HOLD)
  await page.mouse.move(box.x + box.width - 2, box.y + box.height / 2, { steps: 12 })
  await page.mouse.up()
  return (await page.evaluate(() => window.getSelection()?.toString() ?? '')).trim()
}

/** Lo ancho que es lo marcado, sumando sus renglones. Sirve de medida de
 *  «cuánto texto hay dentro» sin tener que guardar la anotación para leer la
 *  cita. */
const painted = (page: Page) =>
  page.evaluate(() => {
    let width = 0
    for (const el of document.querySelectorAll<HTMLElement>('.sel-layer > div')) {
      width += el.getBoundingClientRect().width
    }
    return Math.round(width)
  })

/** Agarra un tirador por su bolita —que va fuera del renglón, no encima— y lo
 *  lleva a un punto. Sin espera: un extremo ya marcado se coge al momento. */
async function dragGrip(page: Page, grip: string, x: number, y: number): Promise<void> {
  const box = (await page.locator(grip).boundingBox())!
  const from = {
    x: box.x + box.width / 2,
    y: grip === '.grip-start' ? box.y : box.y + box.height,
  }
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(x, y, { steps: 12 })
  await page.mouse.up()
}

const heading = (page: Page) => page.getByRole('heading', { name: 'Anotaciones' })

/** Idempotente: el panel puede venir ya abierto —con anotaciones guardadas se
 *  abre solo— y puede estar enseñando el editor de nota en vez de la lista. */
const openPanel = async (page: Page): Promise<void> => {
  const closeNote = page.getByRole('button', { name: 'Cerrar la nota' })
  if ((await closeNote.count()) > 0) await closeNote.click()

  const toggle = page.getByRole('button', { name: 'Anotaciones', exact: true })
  if ((await toggle.getAttribute('aria-pressed')) !== 'true') await toggle.click()
  await expect(heading(page)).toBeVisible()
}

/** Deja las anotaciones apuntando a un texto que no existe en la página, para
 *  ver qué hace el re-anclaje cuando se queda sin nada a lo que agarrarse. */
async function breakAnchors(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const request = indexedDB.open('lecture-xi')
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('annotations', 'readwrite')
      const store = tx.objectStore('annotations')
      const all = store.getAll()
      all.onsuccess = () => {
        for (const record of all.result) {
          record.quote = 'zzzz esto no aparece en ninguna página zzzz'
          record.prefix = 'qqqq'
          record.suffix = 'qqqq'
          record.startOffset = 99_000
          record.endOffset = 99_042
          store.put(record)
        }
      }
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
    db.close()
  })
}

test.use({ viewport: { width: 1280, height: 860 } })

test.beforeEach(async ({ page }) => {
  await page.goto('/')
})

test('soltar una selección saca el popover con los cinco colores', async ({ page }) => {
  await openLibro(page)
  await selectSpan(page, 1)

  await expect(popover(page)).toBeVisible()
  for (const color of ['amarillo', 'verde', 'azul', 'rosa', 'violeta']) {
    await expect(page.getByRole('button', { name: `Subrayar en ${color}` })).toBeVisible()
  }
  await expect(page.getByRole('button', { name: 'Añadir nota' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Copiar cita' })).toBeVisible()

  // Escape lo cierra sin dejar nada guardado…
  await page.keyboard.press('Escape')
  await expect(popover(page)).toHaveCount(0)

  // …y pulsar fuera, también. Pulsar una miniatura no limpia la selección en
  // Chrome, así que este caso es justo el que reabría el popover. Se elige otro
  // renglón porque arrastrar desde dentro de una selección viva la *mueve*, no
  // empieza otra.
  await selectSpan(page, 3)
  await expect(popover(page)).toBeVisible()
  await page.getByRole('button', { name: 'Ir a la página 2' }).click()
  await expect(popover(page)).toHaveCount(0)
  await expect(shapes(page)).toHaveCount(0)
})

test('⧉ copia la cita al portapapeles', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await openLibro(page)
  const quote = await selectSpan(page, 1)

  await page.getByRole('button', { name: 'Copiar cita' }).click()
  await expect(page.getByRole('button', { name: 'Copiar cita' })).toHaveAttribute(
    'class',
    /accent-soft/,
  )
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(quote)
  // Copiar no guarda nada: es un atajo, no una anotación.
  await expect(shapes(page)).toHaveCount(0)
})

test('elegir un color subraya la página y la anotación aparece en el panel', async ({ page }) => {
  await openLibro(page)
  const quote = await selectSpan(page, 1)
  await page.getByRole('button', { name: 'Subrayar en verde' }).click()

  await expect(shapes(page)).toHaveCount(1)
  await expect(popover(page)).toHaveCount(0)

  await openPanel(page)
  await expect(cards(page)).toHaveCount(1)
  await expect(panel(page).getByText(quote, { exact: true })).toBeVisible()
  await expect(
    panel(page).getByRole('heading', { name: 'Uno · La casa del muelle p. 1' }),
  ).toBeVisible()
})

test('el subrayado sobrevive a la recarga: se re-ancla contra el texto', async ({ page }) => {
  await openLibro(page)
  const quote = await selectSpan(page, 2)
  await page.getByRole('button', { name: 'Subrayar en azul' }).click()
  await expect(shapes(page)).toHaveCount(1)

  await page.reload()
  await expect(page.locator('canvas.pdf-canvas').first()).toBeVisible()
  await expect(shapes(page)).toHaveCount(1)

  await openPanel(page)
  await expect(panel(page).getByText(quote, { exact: true })).toBeVisible()
  // Se re-ancló de verdad: no está marcada como huérfana.
  await expect(page.locator('[data-annotation][data-orphaned]')).toHaveCount(0)
})

test('las teclas 1–5 eligen el color desde el popover y sobre lo ya subrayado', async ({ page }) => {
  await openLibro(page)
  await selectSpan(page, 1)
  await expect(popover(page)).toBeVisible()
  await page.keyboard.press('4')

  const rect = shapes(page).first()
  await expect(rect).toHaveCount(1)
  await expect(rect).toHaveAttribute('fill', 'var(--hl-4)')

  // Ya sin popover, la anotación elegida sigue respondiendo a 1–5.
  await page.keyboard.press('2')
  await expect(rect).toHaveAttribute('fill', 'var(--hl-2)')
})

test('la nota se guarda sola y sigue ahí tras recargar', async ({ page }) => {
  await openLibro(page)
  await selectSpan(page, 1)
  await page.getByRole('button', { name: 'Añadir nota' }).click()

  const field = page.getByLabel('Nota de la anotación')
  await expect(field).toBeFocused()
  await field.fill('Frase clave del capítulo.')
  await expect(page.getByText('Guardando')).toBeVisible()
  await expect(page.getByText('Guardando')).toHaveCount(0)

  await page.reload()
  await expect(page.locator('canvas.pdf-canvas').first()).toBeVisible()
  await openPanel(page)
  await expect(page.getByText('Frase clave del capítulo.')).toBeVisible()
})

test('el panel filtra por texto y por color', async ({ page }) => {
  await openLibro(page)
  await selectSpan(page, 1)
  await page.getByRole('button', { name: 'Subrayar en verde' }).click()
  await selectSpan(page, 3)
  await page.getByRole('button', { name: 'Subrayar en rosa' }).click()

  await openPanel(page)
  await expect(cards(page)).toHaveCount(2)

  await page.getByRole('button', { name: 'Filtrar por verde' }).click()
  await expect(cards(page)).toHaveCount(1)
  await expect(page.getByText('1 de 2')).toBeVisible()
  await page.getByRole('button', { name: 'Filtrar por verde' }).click()
  await expect(cards(page)).toHaveCount(2)

  await page.getByLabel('Filtrar anotaciones').fill('zzzz')
  await expect(cards(page)).toHaveCount(0)
  await page.getByRole('button', { name: 'Quitar los filtros' }).click()
  await expect(cards(page)).toHaveCount(2)
})

test('la búsqueda por el panel ignora tildes, como la del documento', async ({ page }) => {
  await openLibro(page)
  // «aprendió a medir el tiempo…» está en la página 1 del fixture.
  const quote = await selectSpan(page, 2)
  expect(quote.length).toBeGreaterThan(0)
  await page.getByRole('button', { name: 'Subrayar en amarillo' }).click()

  await openPanel(page)
  await page.getByLabel('Filtrar anotaciones').fill(quote.slice(0, 12).toUpperCase())
  await expect(cards(page)).toHaveCount(1)
})

test('pulsar una anotación del panel salta a su página', async ({ page }) => {
  await openLibro(page)
  await pageField(page).fill('4')
  await pageField(page).press('Enter')
  await expect(pageField(page)).toHaveValue('4')

  await selectSpan(page, 1, 4)
  await page.getByRole('button', { name: 'Subrayar en amarillo' }).click()
  await openPanel(page)

  await pageField(page).fill('1')
  await pageField(page).press('Enter')
  await expect(pageField(page)).toHaveValue('1')

  await cards(page).first().click()
  await expect(pageField(page)).toHaveValue('4')
})

test('pulsar un subrayado abre el popover para recolorearlo o quitarlo', async ({ page }) => {
  await openLibro(page)
  await selectSpan(page, 1)
  await page.getByRole('button', { name: 'Subrayar en verde' }).click()
  await expect(shapes(page)).toHaveCount(1)

  const box = (await shapes(page).first().boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)

  await expect(page.getByRole('toolbar', { name: 'Anotación' })).toBeVisible()
  await page.getByRole('button', { name: 'Quitar subrayado' }).click()
  await expect(shapes(page)).toHaveCount(0)
})

test('quitar una anotación desde el panel la borra de la página', async ({ page }) => {
  await openLibro(page)
  await selectSpan(page, 1)
  await page.getByRole('button', { name: 'Subrayar en verde' }).click()
  await openPanel(page)

  await page.getByRole('button', { name: 'Quitar la anotación' }).click()
  await page.getByRole('button', { name: 'Confirmar quitar la anotación' }).click()

  await expect(shapes(page)).toHaveCount(0)
  await expect(page.getByText('Aún no hay subrayados')).toBeVisible()
})

test('una anotación sin anclaje se pinta en gris en vez de desaparecer', async ({ page }) => {
  await openLibro(page)
  await selectSpan(page, 1)
  await page.getByRole('button', { name: 'Subrayar en verde' }).click()
  await expect(shapes(page)).toHaveCount(1)

  await breakAnchors(page)
  await page.reload()
  await expect(page.locator('canvas.pdf-canvas').first()).toBeVisible()

  // Sigue estando, donde estaba, pero sin mentir sobre el texto de debajo.
  await expect(page.locator('[data-annotation][data-orphaned]')).toHaveCount(1)
  await expect(shapes(page).first()).toHaveAttribute('fill', 'var(--c-hl-orphan)')

  await openPanel(page)
  await expect(panel(page).getByText('Sin anclaje: se muestra donde estaba')).toBeVisible()
})

test('una selección que cruza dos páginas guarda una anotación por página', async ({ page }) => {
  await openLibro(page)

  // Alejar hasta que dos páginas caben a la vez en la ventana.
  for (let i = 0; i < 5; i++) await page.keyboard.press('ControlOrMeta+-')
  const first = page.locator('.pdf-page[data-page="1"] .textLayer span').last()
  const second = page.locator('.pdf-page[data-page="2"] .textLayer span').first()
  await expect(first).toBeVisible()
  await expect(second).toBeVisible()

  const from = (await first.boundingBox())!
  const to = (await second.boundingBox())!
  await page.mouse.move(from.x + 1, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(to.x + to.width - 1, to.y + to.height / 2, { steps: 20 })
  await page.mouse.up()

  await expect(popover(page)).toBeVisible()
  await page.getByRole('button', { name: 'Subrayar en azul' }).click()

  await openPanel(page)
  await expect(cards(page)).toHaveCount(2)
  // Las dos anotaciones están en páginas distintas pero en el mismo capítulo:
  // el índice manda sobre el número de página y las junta bajo una cabecera.
  await expect(
    panel(page).getByRole('heading', { name: 'Uno · La casa del muelle p. 1' }),
  ).toBeVisible()
  await expect(panel(page).getByRole('heading', { level: 3 })).toHaveCount(1)
})

test('un PDF sin capa de texto avisa y se subraya arrastrando un área', async ({ page }) => {
  await open(page, 'escaneado.pdf', 'escaneado')
  await expect(page.getByText('PDF sin texto — resaltado por área').first()).toBeVisible()
  await expect(pageField(page)).toHaveValue('1')

  const sheet = page.locator('.pdf-page[data-page="1"]')
  const box = (await sheet.boundingBox())!
  await page.mouse.move(box.x + 80, box.y + 120)
  await page.mouse.down()
  await page.mouse.move(box.x + 320, box.y + 190, { steps: 12 })
  await page.mouse.up()

  await expect(popover(page)).toBeVisible()
  // Sin texto no hay cita que copiar, así que ese botón no se ofrece.
  await expect(page.getByRole('button', { name: 'Copiar cita' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Subrayar en rosa' }).click()

  await expect(shapes(page)).toHaveCount(1)
  await openPanel(page)
  await expect(panel(page).getByText('Resaltado por área', { exact: true })).toBeVisible()
  // Un escaneado no trae índice: sin secciones la cabecera vuelve a ser la
  // página, que es el respaldo de toda la vida.
  await expect(panel(page).getByRole('heading', { name: 'Página 1' })).toBeVisible()

  await page.reload()
  await expect(page.locator('canvas.pdf-canvas').first()).toBeVisible()
  await expect(shapes(page)).toHaveCount(1)
})

test('⌘J abre y cierra el panel, y al reabrir el documento sale solo', async ({ page }) => {
  await openLibro(page)
  await page.keyboard.press('ControlOrMeta+j')
  await expect(page.getByRole('heading', { name: 'Anotaciones' })).toBeVisible()

  // El panel se queda 312 px de ancho y el lienzo reajusta la escala con el
  // retardo de su `ResizeObserver`. Hay que dejarle acabar: si el papel se
  // recoloca a media pulsación, el arrastre termina en otro renglón.
  await page.waitForTimeout(400)
  await selectSpan(page, 1)
  await page.getByRole('button', { name: 'Subrayar en verde' }).click()
  await expect(shapes(page)).toHaveCount(1)

  await page.keyboard.press('ControlOrMeta+j')
  await expect(page.getByRole('heading', { name: 'Anotaciones' })).toHaveCount(0)

  // Con anotaciones guardadas, el panel se abre solo al volver a entrar.
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Anotaciones' })).toBeVisible()
})

test('la tarjeta de la biblioteca cuenta las anotaciones', async ({ page }) => {
  await openLibro(page)
  await selectSpan(page, 1)
  await page.getByRole('button', { name: 'Subrayar en verde' }).click()
  await selectSpan(page, 3)
  await page.getByRole('button', { name: 'Subrayar en azul' }).click()

  await page.getByRole('button', { name: 'Volver a la biblioteca' }).click()
  await expect(page.getByRole('article').first()).toContainText('2 notas')
})

test('anotar no genera ni una petición fuera del propio origen', async ({ page }) => {
  const outside: string[] = []
  page.on('request', (request) => {
    if (!request.url().startsWith(page.url().split('#')[0]!.replace(/\/$/, ''))) {
      if (!request.url().startsWith('http://localhost:4173')) outside.push(request.url())
    }
  })

  await openLibro(page)
  await selectSpan(page, 1)
  await page.getByRole('button', { name: 'Añadir nota' }).click()
  await page.getByLabel('Nota de la anotación').fill('Una nota cualquiera.')
  await openPanel(page)
  await page.waitForTimeout(400)

  expect(outside).toEqual([])
})

test.describe('móvil', () => {
  // Playwright no emula móvil en Firefox —`isMobile` no está soportado ahí—,
  // así que el navegador se queda con puntero fino y estas pruebas medirían
  // el gesto de escritorio creyendo que miden el del dedo.
  test.skip(({ browserName }) => browserName === 'firefox', 'isMobile no existe en Firefox')
  test.use({ viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true })

  test('se marca manteniendo pulsado, y sin la selección del sistema', async ({ page }) => {
    await open(page, 'libro.pdf', 'libro')
    await selectSpan(page, 1)
    await expect(popover(page)).toBeVisible()

    // La capa de texto es inseleccionable: es lo que quita la lupa. Que el
    // popover esté ahí con el navegador sin selección demuestra que el gesto
    // lo ha llevado la app.
    expect(await page.evaluate(() => window.getSelection()?.toString() ?? '')).toBe('')
    // Y por eso lo marcado se pinta a mano: si no, el popover flotaría sobre
    // un párrafo sin señalar.
    await expect(page.locator('.sel-layer > div').first()).toBeVisible()
  })

  test('un arrastre sin mantener no marca nada: eso es pasar página', async ({ page }) => {
    await open(page, 'libro.pdf', 'libro')
    const span = page.locator('.pdf-page[data-page="1"] .textLayer span').nth(1)
    await expect(span).toBeVisible()
    const box = (await span.boundingBox())!

    await page.mouse.move(box.x + 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width - 2, box.y + box.height / 2, { steps: 12 })
    await page.mouse.up()

    await expect(popover(page)).toHaveCount(0)
    await expect(page.locator('.sel-layer > div')).toHaveCount(0)
  })

  test('lo marcado llega hasta donde se levanta el dedo', async ({ page }) => {
    await open(page, 'libro.pdf', 'libro')
    const span = page.locator('.pdf-page[data-page="1"] .textLayer span').nth(1)
    await expect(span).toBeVisible()
    const box = (await span.boundingBox())!
    await selectSpan(page, 1)

    // Un arrastre corto cabe entero entre dos fotogramas: si el último
    // movimiento no se atendiera al soltar, lo marcado se quedaría donde
    // alcanzó el último que sí tuvo, que es a media palabra.
    const rect = (await page.locator('.sel-layer > div').first().boundingBox())!
    expect(rect.width).toBeGreaterThan(box.width * 0.9)
  })

  test('lo marcado deja un tirador en cada extremo', async ({ page }) => {
    await open(page, 'libro.pdf', 'libro')
    await selectSpan(page, 1)
    await expect(popover(page)).toBeVisible()

    // Sin ellos, afinar una selección hecha con el pulgar obliga a rehacerla
    // entera: el dedo tapa el renglón y nunca cae donde uno quería.
    await expect(page.locator('.grip-start')).toHaveCount(1)
    await expect(page.locator('.grip-end')).toHaveCount(1)
  })

  test('arrastrar el tirador de fin estira lo marcado', async ({ page }) => {
    await open(page, 'libro.pdf', 'libro')
    await selectSpan(page, 1)
    const before = await painted(page)

    const target = page.locator('.pdf-page[data-page="1"] .textLayer span').nth(3)
    const to = (await target.boundingBox())!
    await dragGrip(page, '.grip-end', to.x + to.width - 2, to.y + to.height / 2)

    // Y el popover vuelve, ahora sobre la selección nueva: ajustar no es
    // descartar.
    await expect(popover(page)).toBeVisible()
    expect(await painted(page)).toBeGreaterThan(before)
  })

  test('el tirador de inicio estira por el otro lado', async ({ page }) => {
    await open(page, 'libro.pdf', 'libro')
    await selectSpan(page, 3)
    const before = await painted(page)

    const target = page.locator('.pdf-page[data-page="1"] .textLayer span').nth(1)
    const to = (await target.boundingBox())!
    await dragGrip(page, '.grip-start', to.x + 2, to.y + to.height / 2)

    await expect(popover(page)).toBeVisible()
    expect(await painted(page)).toBeGreaterThan(before)
  })

  test('el tirador no se agarra si no hay nada marcado', async ({ page }) => {
    await open(page, 'libro.pdf', 'libro')
    await expect(page.locator('.grip-start')).toHaveCount(0)

    // Y descartar la selección se los lleva con ella.
    await selectSpan(page, 1)
    await expect(page.locator('.grip-start')).toHaveCount(1)
    await page.mouse.click(195, 400)
    await expect(popover(page)).toHaveCount(0)
    await expect(page.locator('.grip-start')).toHaveCount(0)
    await expect(page.locator('.sel-layer > div')).toHaveCount(0)
  })

  test('el bottom sheet enseña las anotaciones y se cierra arrastrándolo', async ({ page }) => {
    await open(page, 'libro.pdf', 'libro')
    await selectSpan(page, 1)
    await page.getByRole('button', { name: 'Subrayar en verde' }).click()

    await page.getByRole('button', { name: 'Anotaciones', exact: true }).click()
    const sheet = page.getByRole('dialog', { name: 'Anotaciones' })
    await expect(sheet).toBeVisible()
    await expect(cards(page)).toHaveCount(1)

    const box = (await sheet.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + 8)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2, box.y + 260, { steps: 10 })
    await page.mouse.up()

    await expect(sheet).toHaveCount(0)
  })
})
