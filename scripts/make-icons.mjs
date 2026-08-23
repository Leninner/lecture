// Rasteriza el mismo dibujo de public/favicon.svg a los PNG que pide el
// manifiesto. Se escribe el PNG a mano —zlib y poco más— para no añadir una
// dependencia de imagen que solo serviría para esto.
//
// Ejecutar: node scripts/make-icons.mjs
import { deflateSync } from 'node:zlib'
import { writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const out = (name) => join(here, '..', 'public', name)

const GREEN = [0x1e, 0x9e, 0x5a]
const YELLOW = [0xff, 0xe0, 0x66]
const WHITE = [0xff, 0xff, 0xff]

/** Las mismas figuras del favicon, en su lienzo original de 32. */
const SHAPES = [
  { x: 8, y: 9, w: 16, h: 2.6, r: 1.3, color: WHITE, alpha: 0.55 },
  { x: 8, y: 14.7, w: 16, h: 2.6, r: 1.3, color: YELLOW, alpha: 1 },
  { x: 8, y: 20.4, w: 10, h: 2.6, r: 1.3, color: WHITE, alpha: 0.55 },
]

/** Dentro del rectángulo redondeado: se lleva el punto al rectángulo interior
 *  y se mide la distancia. Es el test de siempre, y vale para las esquinas. */
const inside =
  ({ x, y, w, h, r }) =>
  (px, py) => {
    if (px < x || py < y || px > x + w || py > y + h) return false
    const cx = Math.min(Math.max(px, x + r), x + w - r)
    const cy = Math.min(Math.max(py, y + r), y + h - r)
    const dx = px - cx
    const dy = py - cy
    return dx * dx + dy * dy <= r * r
  }

/** 4×4 muestras por píxel: suficiente para que los bordes no salgan dentados
 *  y más barato que montar un rasterizador de verdad. */
const SAMPLES = 4

function paint(size, { maskable = false } = {}) {
  const pixels = Buffer.alloc(size * size * 4)
  // El fondo de un icono maskable llega hasta el borde y el dibujo se encoge:
  // el sistema puede recortarlo en círculo.
  const scale = size / 32
  const field = maskable
    ? { x: 0, y: 0, w: 32, h: 32, r: 0 }
    : { x: 0, y: 0, w: 32, h: 32, r: 7.5 }
  const shrink = maskable ? 0.6 : 1
  const shift = maskable ? 16 * (1 - shrink) : 0

  const place = (s) => ({
    ...s,
    x: s.x * shrink + shift,
    y: s.y * shrink + shift,
    w: s.w * shrink,
    h: s.h * shrink,
    r: s.r * shrink,
  })

  const layers = [
    { hit: inside(field), color: GREEN, alpha: 1 },
    ...SHAPES.map((s) => {
      const placed = place(s)
      return { hit: inside(placed), color: placed.color, alpha: placed.alpha }
    }),
  ]

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0
      let g = 0
      let b = 0
      let a = 0
      for (const layer of layers) {
        let covered = 0
        for (let sy = 0; sy < SAMPLES; sy++) {
          for (let sx = 0; sx < SAMPLES; sx++) {
            const x = (px + (sx + 0.5) / SAMPLES) / scale
            const y = (py + (sy + 0.5) / SAMPLES) / scale
            if (layer.hit(x, y)) covered++
          }
        }
        if (covered === 0) continue
        // Composición «source over» sobre lo que ya hubiera debajo.
        const la = (covered / (SAMPLES * SAMPLES)) * layer.alpha
        r = layer.color[0] * la + r * (1 - la)
        g = layer.color[1] * la + g * (1 - la)
        b = layer.color[2] * la + b * (1 - la)
        a = la + a * (1 - la)
      }
      const at = (py * size + px) * 4
      pixels[at] = Math.round(r)
      pixels[at + 1] = Math.round(g)
      pixels[at + 2] = Math.round(b)
      pixels[at + 3] = Math.round(a * 255)
    }
  }
  return pixels
}

const CRC_TABLE = (() => {
  const table = new Int32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c
  }
  return table
})()

function crc32(buffer) {
  let c = 0xffffffff
  for (const byte of buffer) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([length, body, crc])
}

function png(size, pixels) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8 // bits por canal
  ihdr[9] = 6 // RGBA
  // Cada scanline lleva delante su byte de filtro; 0 = ninguno.
  const raw = Buffer.alloc(size * (size * 4 + 1))
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0
    pixels.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4)
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

const targets = [
  { name: 'pwa-192.png', size: 192, maskable: false },
  { name: 'pwa-512.png', size: 512, maskable: false },
  { name: 'pwa-512-maskable.png', size: 512, maskable: true },
  { name: 'apple-touch-icon.png', size: 180, maskable: false },
]

for (const { name, size, maskable } of targets) {
  const data = png(size, paint(size, { maskable }))
  writeFileSync(out(name), data)
  console.log(`public/${name} · ${size}×${size} · ${(data.length / 1024).toFixed(1)} kB`)
}
