// Genera tests/fixtures/escaneado.pdf: dos páginas que son *solo* una imagen en
// escala de grises, sin una sola operación de texto. Es lo que hace falta para
// probar el modo área, porque `probeTextLayer` devuelve false de verdad.
//
// Se escribe a mano en vez de con una librería para no añadir una dependencia
// que solo sirve para esto. Ejecutar: node scripts/make-scan-fixture.mjs
import { deflateSync } from 'node:zlib'
import { writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const out = join(here, '..', 'tests', 'fixtures', 'escaneado.pdf')

const W = 620
const H = 800
const PAPER = 0xf0
const INK = 0x2a

/** PRNG determinista: el fixture tiene que salir byte a byte igual cada vez. */
function rng(seed) {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 0x100000000
  }
}

/** Una página escaneada: renglones de tinta con bordes sucios y grano. */
function page(seed, lines) {
  const random = rng(seed)
  const pixels = Buffer.alloc(W * H, PAPER)
  const put = (x, y, value) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return
    pixels[y * W + x] = value
  }

  let y = 90
  for (let line = 0; line < lines; line++) {
    // Un renglón: palabras de ancho variable separadas por espacios.
    const height = 11
    const right = 70 + Math.floor((W - 150) * (0.6 + random() * 0.4))
    let x = 70
    while (x < right) {
      const word = 18 + Math.floor(random() * 62)
      for (let dx = 0; dx < word && x + dx < right; dx++) {
        for (let dy = 0; dy < height; dy++) {
          // Los trazos no son macizos: así se parece a tinta y no a una barra.
          if (random() < 0.42) continue
          put(x + dx, y + dy, INK + Math.floor(random() * 60))
        }
      }
      x += word + 8 + Math.floor(random() * 10)
    }
    y += height + 13
    // Un párrafo cada pocas líneas.
    if (line % 6 === 5) y += 14
  }

  // Grano de escáner sobre todo el papel.
  for (let i = 0; i < pixels.length; i++) {
    if (random() < 0.06) pixels[i] = Math.max(0, pixels[i] - Math.floor(random() * 26))
  }
  return deflateSync(pixels, { level: 9 })
}

const images = [page(7, 34), page(1987, 22)]

const chunks = []
let length = 0
const push = (text) => {
  const buffer = Buffer.isBuffer(text) ? text : Buffer.from(text, 'latin1')
  chunks.push(buffer)
  length += buffer.length
}

const offsets = []
const object = (n, body, stream) => {
  offsets[n] = length
  push(`${n} 0 obj\n${body}\n`)
  if (stream) {
    push('stream\n')
    push(stream)
    push('\nendstream\n')
  }
  push('endobj\n')
}

push('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n')

// 1 catálogo · 2 páginas · 3,5 páginas · 4,6 imágenes · 7,8 contenidos
object(1, '<< /Type /Catalog /Pages 2 0 R >>')
object(2, '<< /Type /Pages /Kids [3 0 R 5 0 R] /Count 2 >>')

const content = 'q 612 0 0 792 0 0 cm /Im0 Do Q'
const pageDict = (image, contents) =>
  `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] ` +
  `/Resources << /XObject << /Im0 ${image} 0 R >> >> /Contents ${contents} 0 R >>`
const imageDict = (data) =>
  `<< /Type /XObject /Subtype /Image /Width ${W} /Height ${H} /ColorSpace /DeviceGray ` +
  `/BitsPerComponent 8 /Filter /FlateDecode /Length ${data.length} >>`

object(3, pageDict(4, 7))
object(4, imageDict(images[0]), images[0])
object(5, pageDict(6, 8))
object(6, imageDict(images[1]), images[1])
object(7, `<< /Length ${content.length} >>`, Buffer.from(content, 'latin1'))
object(8, `<< /Length ${content.length} >>`, Buffer.from(content, 'latin1'))

const startxref = length
const count = 9
push(`xref\n0 ${count}\n0000000000 65535 f \n`)
for (let n = 1; n < count; n++) push(`${String(offsets[n]).padStart(10, '0')} 00000 n \n`)
push(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${startxref}\n%%EOF\n`)

writeFileSync(out, Buffer.concat(chunks))
console.log(`${out} · ${(Buffer.concat(chunks).length / 1024).toFixed(0)} kB`)
