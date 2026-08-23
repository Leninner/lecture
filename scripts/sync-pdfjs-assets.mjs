// Copia los assets de pdfjs-dist a public/pdfjs para servirlos localmente.
// Restricción del proyecto: cero llamadas de red en runtime, nada de CDN.
import { cp, mkdir, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

const require = createRequire(import.meta.url)
const pkgRoot = dirname(require.resolve('pdfjs-dist/package.json'))
const dest = join(process.cwd(), 'public', 'pdfjs')

// cmaps: PDFs con codificaciones CJK. standard_fonts: las 14 fuentes base no
// incrustadas. wasm: decodificadores de imagen (JPEG2000, OpenJPEG). iccs: perfiles
// de color. Sin ellos pdf.js intenta ir a la red y la página se rompe en silencio.
const dirs = ['cmaps', 'standard_fonts', 'wasm', 'iccs']

await rm(dest, { recursive: true, force: true })
await mkdir(dest, { recursive: true })
for (const d of dirs) {
  await cp(join(pkgRoot, d), join(dest, d), { recursive: true })
}
console.log(`pdfjs assets → public/pdfjs (${dirs.join(', ')})`)
