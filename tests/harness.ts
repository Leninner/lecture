import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test as base, type BrowserContext } from '@playwright/test'

/** WebKit con contexto efímero no sabe guardar un `Blob` en IndexedDB: falla con
 *  «Error preparing Blob/File data to be stored in object store» hasta con un
 *  Blob vacío. No es cosa de Safari —con un perfil en disco entra sin
 *  rechistar—, sino de que el almacén efímero de WebKit vive en memoria y los
 *  blobs necesitan respaldo en archivo. Es, de hecho, lo mismo que le pasa a una
 *  ventana privada de Safari.
 *
 *  Como el PDF *es* un Blob, sin esto no se puede probar ni una pantalla en
 *  WebKit. Se le da un perfil de verdad, que es lo que tiene una ventana normal.
 *  Guardar los bytes como ArrayBuffer para esquivarlo sería peor: `listDocuments`
 *  lee todos los registros para pintar la biblioteca, y con Blob los bytes se
 *  quedan fuera del registro hasta que alguien abre el documento.
 *
 *  Los demás navegadores siguen con el contexto de siempre, con su traza y sus
 *  capturas; el de WebKit se monta a mano, así que la traza también. */
export const test = base.extend<{ context: BrowserContext }>({
  context: async (
    { playwright, browserName, contextOptions, launchOptions, context },
    use,
    testInfo,
  ) => {
    if (browserName !== 'webkit') {
      await use(context)
      return
    }

    const profile = mkdtempSync(join(tmpdir(), 'lecture-xi-webkit-'))
    const persistent = await playwright.webkit.launchPersistentContext(profile, {
      ...launchOptions,
      ...contextOptions,
    })

    // Lo mismo que hace `trace: 'on-first-retry'` para los otros dos.
    const tracing = testInfo.retry > 0
    if (tracing) await persistent.tracing.start({ screenshots: true, snapshots: true })

    await use(persistent)

    if (tracing) {
      const path = testInfo.outputPath('trace.zip')
      await persistent.tracing.stop({ path })
      testInfo.attachments.push({ name: 'trace', path, contentType: 'application/zip' })
    }
    await persistent.close()
    rmSync(profile, { recursive: true, force: true })
  },
})

export { expect, devices, type Locator, type Page } from '@playwright/test'
