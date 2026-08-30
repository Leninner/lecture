import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, type Page, test } from './harness'

const here = dirname(fileURLToPath(import.meta.url))
const fixture = (name: string) => join(here, 'fixtures', name)

/** Fija la preferencia antes de que arranque la app: el store la lee al
 *  construirse, así que ponerla después no serviría de nada. */
const usePref = (page: Page, pref: string) =>
  page.addInitScript((value) => localStorage.setItem('lecture-xi.layout', value), pref)

async function openLibro(page: Page): Promise<void> {
  await page.goto('/')
  await page.locator('input[type=file]').first().setInputFiles(fixture('libro.pdf'))
  const link = page.getByRole('link', { name: 'Abrir libro' })
  await expect(link).toBeVisible()
  await link.click()
  await expect(page.locator('canvas.pdf-canvas').first()).toBeVisible()
  await page.waitForTimeout(500)
}

/** El contenedor de scroll del lector. */
const scroller = (page: Page) =>
  page.evaluate(() => {
    const el = document.querySelector('.pdf-page')?.closest('[tabindex="-1"]') as HTMLElement
    return {
      snap: getComputedStyle(el).scrollSnapType,
      scrollW: el.scrollWidth,
      scrollH: el.scrollHeight,
      clientW: el.clientWidth,
      clientH: el.clientHeight,
    }
  })

/** Caja de una página concreta. */
const sheet = (page: Page, n: number) =>
  page.locator(`.pdf-page[data-page="${n}"]`).boundingBox()

/** Las hojas que de verdad se están viendo: más de media dentro del lienzo por
 *  los dos ejes. Sirve para los cuatro modos, que es lo que hace falta para
 *  comparar «pasar hoja» entre ellos. */
const shown = (page: Page) =>
  page.evaluate(() => {
    const el = document.querySelector('.pdf-page')?.closest('[tabindex="-1"]') as HTMLElement
    const box = el.getBoundingClientRect()
    const out: number[] = []
    for (const node of document.querySelectorAll<HTMLElement>('.pdf-page')) {
      const r = node.getBoundingClientRect()
      const down = Math.min(r.bottom, box.bottom) - Math.max(r.y, box.y)
      const across = Math.min(r.right, box.right) - Math.max(r.x, box.x)
      if (down > r.height / 2 && across > r.width / 2) out.push(Number(node.dataset.page))
    }
    return out.sort((a, b) => a - b)
  })

/** `scroll-snap-stop` del hueco: es lo que decide si un impulso pasa una hoja
 *  o diez. */
const snapStop = (page: Page) =>
  page.evaluate(() => {
    const slot = document.querySelector('.pdf-page')?.parentElement as HTMLElement
    return getComputedStyle(slot).scrollSnapStop
  })

/** Toque a lo ancho del lienzo, a media altura. Las coordenadas son las del
 *  lienzo y no las de la ventana: con el panel lateral abierto el papel no
 *  empieza en el borde de la pantalla, y las zonas se miden sobre el papel. */
const tap = async (page: Page, fraction: number) => {
  const box = await page.evaluate(() => {
    const el = document.querySelector('.pdf-page')?.closest('[tabindex="-1"]') as HTMLElement
    const r = el.getBoundingClientRect()
    return { x: r.x, y: r.y, w: r.width, h: r.height }
  })
  await page.mouse.click(box.x + box.w * fraction, box.y + box.h / 2)
}

/** Lo que pasa desde que se levanta el dedo hasta que el papel se queda
 *  quieto. Se mide dentro de la página, con el último `scroll` que llega: desde
 *  fuera solo se puede sondear, y sondear mide el sondeo. */
async function turnTime(page: Page, fraction: number): Promise<number> {
  await page.evaluate(() => {
    const el = document.querySelector('.pdf-page')?.closest('[tabindex="-1"]') as HTMLElement
    const w = { up: 0, last: 0 }
    ;(window as unknown as Record<string, unknown>).__turn = w
    el.addEventListener('scroll', () => {
      w.last = performance.now()
    }, { passive: true })
    document.addEventListener('pointerup', () => {
      w.up = performance.now()
    }, { capture: true })
  })
  await tap(page, fraction)
  await page.waitForTimeout(1200)
  return page.evaluate(() => {
    const w = (window as unknown as Record<string, { up: number; last: number }>).__turn!
    return w.last - w.up
  })
}

test.describe('escritorio', () => {
  test.use({ viewport: { width: 1280, height: 860 } })

  test('con ratón, «Auto» sigue siendo el scroll continuo de siempre', async ({ page }) => {
    await openLibro(page)
    const box = await scroller(page)
    expect(box.snap).toBe('none')
    // Vertical: hay recorrido a lo alto y no a lo ancho.
    expect(box.scrollH).toBeGreaterThan(box.clientH)
    expect(box.scrollW).toBeLessThanOrEqual(box.clientW + 1)
  })

  test('libro pone dos hojas lado a lado', async ({ page }) => {
    await usePref(page, 'book')
    await openLibro(page)

    // La portada va suelta, así que el primer pliego es 2-3.
    const left = await sheet(page, 2)
    const right = await sheet(page, 3)
    expect(left).not.toBeNull()
    expect(right).not.toBeNull()
    expect(Math.abs(left!.y - right!.y)).toBeLessThan(2)
    expect(right!.x).toBeGreaterThan(left!.x + left!.width - 1)
  })

  test('la portada se queda sola', async ({ page }) => {
    await usePref(page, 'book')
    await openLibro(page)
    const first = await sheet(page, 1)
    const second = await sheet(page, 2)
    expect(second!.y).toBeGreaterThan(first!.y + first!.height - 1)
  })

  test('swipe pone el recorrido en horizontal', async ({ page }) => {
    await usePref(page, 'swipe')
    await openLibro(page)

    const box = await scroller(page)
    expect(box.snap).toBe('x mandatory')
    expect(box.scrollW).toBeGreaterThan(box.clientW)

    const one = await sheet(page, 1)
    const two = await sheet(page, 2)
    expect(two!.x).toBeGreaterThan(one!.x + one!.width - 1)
    expect(Math.abs(one!.y - two!.y)).toBeLessThan(2)
  })
})

test.describe('pantalla estrecha', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('libro guardado cae a continuo cuando no caben dos hojas', async ({ page }) => {
    await usePref(page, 'book')
    await openLibro(page)

    const box = await scroller(page)
    expect(box.snap).toBe('none')
    // Una debajo de otra, no lado a lado.
    const one = await sheet(page, 1)
    const two = await sheet(page, 2)
    expect(two!.y).toBeGreaterThan(one!.y + one!.height - 1)
  })

  test('una página cada vez encaja en el eje vertical', async ({ page }) => {
    await usePref(page, 'page')
    await openLibro(page)

    const box = await scroller(page)
    expect(box.snap).toBe('y mandatory')
    expect(box.scrollH).toBeGreaterThan(box.clientH)
  })

  test('encajada, la página no queda debajo de la barra', async ({ page }) => {
    await usePref(page, 'page')
    await openLibro(page)

    const header = await page.locator('header').boundingBox()
    const one = await sheet(page, 1)
    expect(one!.y).toBeGreaterThanOrEqual(header!.y + header!.height - 1)
  })

  test('saltar a una página tampoco la deja debajo de la barra', async ({ page }) => {
    await usePref(page, 'page')
    await openLibro(page)

    await page.getByRole('button', { name: 'Panel lateral' }).click()
    await page.getByRole('button', { name: 'Ir a la página 4' }).click()
    await page.waitForTimeout(400)

    const header = await page.locator('header').boundingBox()
    const four = await sheet(page, 4)
    expect(four!.y).toBeGreaterThanOrEqual(header!.y + header!.height - 1)
  })
})

test.describe('el ajuste', () => {
  test.use({ viewport: { width: 1280, height: 860 } })

  test('cambiar la disposición en Ajustes se nota en el lector', async ({ page }) => {
    await openLibro(page)
    expect((await scroller(page)).snap).toBe('none')

    // En escritorio la toolbar del lector no lleva Ajustes: se va por la ruta.
    await page.goto('/#/ajustes')
    await page.getByRole('radio', { name: 'Swipe' }).click()
    await page.goBack()

    await expect(page.locator('canvas.pdf-canvas').first()).toBeVisible()
    await expect.poll(async () => (await scroller(page)).snap).toBe('x mandatory')
  })
})

test.describe('pasar hoja con el dedo', () => {
  // Playwright no emula móvil en Firefox —`isMobile` no está soportado ahí—,
  // así que el navegador se queda con puntero fino y esto no se enciende.
  test.skip(({ browserName }) => browserName === 'firefox', 'isMobile no existe en Firefox')
  test.use({ viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true })

  test('en swipe, la derecha pasa hoja y la izquierda vuelve', async ({ page }) => {
    await usePref(page, 'swipe')
    await openLibro(page)
    expect(await shown(page)).toEqual([1])

    await tap(page, 0.9)
    await expect.poll(() => shown(page)).toEqual([2])
    await tap(page, 0.9)
    await expect.poll(() => shown(page)).toEqual([3])

    await tap(page, 0.1)
    await expect.poll(() => shown(page)).toEqual([2])
  })

  test('en swipe, un impulso se queda en la hoja siguiente', async ({ page }) => {
    // `scroll-snap-stop: always` es lo que corta la inercia en el hueco de al
    // lado. Sin él, un gesto medio rápido se lleva diez páginas por delante.
    await usePref(page, 'swipe')
    await openLibro(page)
    expect(await snapStop(page)).toBe('always')
  })

  test('en una página, los lados también pasan hoja', async ({ page }) => {
    await usePref(page, 'page')
    await openLibro(page)
    expect(await snapStop(page)).toBe('always')
    expect(await shown(page)).toEqual([1])

    await tap(page, 0.9)
    await expect.poll(() => shown(page)).toEqual([2])
    await tap(page, 0.1)
    await expect.poll(() => shown(page)).toEqual([1])
  })

  test('el papel llega enseguida, no cuando le parece al navegador', async ({ page }) => {
    // Pasar hoja es una respuesta, no una escena: el `scrollTo` suave del
    // navegador se toma casi medio segundo para un salto de pantalla, y eso
    // se siente como que el toque no ha entrado.
    await usePref(page, 'page')
    await openLibro(page)
    expect(await turnTime(page, 0.9)).toBeLessThan(340)
  })

  test('toques seguidos pasan una hoja cada uno, sin esperar a que llegue', async ({ page }) => {
    // A media animación lo que se ve es todavía la hoja de partida: si el
    // segundo toque saliera de ahí, o repetiría destino o se saltaría una.
    await usePref(page, 'page')
    await openLibro(page)

    await tap(page, 0.9)
    await page.waitForTimeout(90)
    await tap(page, 0.9)
    await page.waitForTimeout(90)
    await tap(page, 0.9)
    await expect.poll(() => shown(page)).toEqual([4])

    await tap(page, 0.1)
    await page.waitForTimeout(90)
    await tap(page, 0.1)
    await expect.poll(() => shown(page)).toEqual([2])
  })

  test('tras pasar hoja el encaje vuelve a estar puesto', async ({ page }) => {
    // La animación lo apaga para que `mandatory` no la re-encaje a cada
    // fotograma; dejarlo apagado convertiría el lector en un scroll suelto.
    await usePref(page, 'page')
    await openLibro(page)
    await tap(page, 0.9)
    await expect.poll(() => shown(page)).toEqual([2])
    await expect.poll(async () => (await scroller(page)).snap).toBe('y mandatory')
  })

  test('el centro no pasa hoja: enseña y esconde las barras', async ({ page }) => {
    await usePref(page, 'page')
    await openLibro(page)

    await tap(page, 0.5)
    await expect.poll(() => page.locator('header').boundingBox().then((b) => b!.y + b!.height))
      .toBeLessThanOrEqual(1)
    expect(await shown(page)).toEqual([1])
  })

  test('en «Auto», que en el teléfono es una página, también', async ({ page }) => {
    // «Auto» no es un modo: es el modo que toque. Lo que manda es la
    // disposición que hay en pantalla, y esa pagina.
    await openLibro(page)
    expect(await snapStop(page)).toBe('always')
    expect(await shown(page)).toEqual([1])

    await tap(page, 0.9)
    await expect.poll(() => shown(page)).toEqual([2])
  })

  test('en continuo no: ahí no hay «siguiente» que valga', async ({ page }) => {
    await usePref(page, 'flow')
    await openLibro(page)
    await tap(page, 0.9)
    await page.waitForTimeout(400)
    expect(await shown(page)).toEqual([1])
    expect(await snapStop(page)).toBe('normal')
  })
})

test.describe('pasar pliego en tablet apaisado', () => {
  test.skip(({ browserName }) => browserName === 'firefox', 'isMobile no existe en Firefox')
  test.use({ viewport: { width: 1112, height: 834 }, isMobile: true, hasTouch: true })

  test('en libro, la derecha pasa el pliego entero', async ({ page }) => {
    await usePref(page, 'book')
    await openLibro(page)
    // La portada va suelta.
    expect(await shown(page)).toEqual([1])

    await tap(page, 0.92)
    await expect.poll(() => shown(page)).toEqual([2, 3])
    await tap(page, 0.08)
    await expect.poll(() => shown(page)).toEqual([1])
  })
})

test.describe('con ratón no se pagina', () => {
  test.use({ viewport: { width: 1280, height: 860 } })

  test('en swipe, un clic al borde no pasa hoja ni corta la inercia', async ({ page }) => {
    await usePref(page, 'swipe')
    await openLibro(page)
    expect(await snapStop(page)).toBe('normal')

    await tap(page, 0.95)
    await page.waitForTimeout(400)
    expect(await shown(page)).toEqual([1])
  })
})
