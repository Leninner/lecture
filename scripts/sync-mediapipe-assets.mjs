// Copia el runtime de MediaPipe a public/mediapipe y baja una vez el modelo de
// manos. Misma restricción que pdf.js: cero llamadas de red en runtime. La red
// solo se usa aquí, al preparar el build, y si ya está el modelo ni eso.
import { access, cp, mkdir, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

const require = createRequire(import.meta.url)
// El paquete no exporta su package.json: se sale del bundle principal.
const pkgRoot = dirname(require.resolve('@mediapipe/tasks-vision'))
const dest = join(process.cwd(), 'public', 'mediapipe')
const MODEL = join(dest, 'hand_landmarker.task')
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task'

// Solo las variantes que elige `FilesetResolver`: con SIMD y sin él. La de
// módulo ES no se usa.
const files = [
  'vision_wasm_internal.js',
  'vision_wasm_internal.wasm',
  'vision_wasm_nosimd_internal.js',
  'vision_wasm_nosimd_internal.wasm',
]

await rm(join(dest, 'wasm'), { recursive: true, force: true })
await mkdir(join(dest, 'wasm'), { recursive: true })
for (const f of files) await cp(join(pkgRoot, 'wasm', f), join(dest, 'wasm', f))

const exists = await access(MODEL).then(
  () => true,
  () => false,
)
if (!exists) {
  try {
    const res = await fetch(MODEL_URL)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    await writeFile(MODEL, Buffer.from(await res.arrayBuffer()))
  } catch (error) {
    // Sin red no se rompe el build: los gestos dirán que falta el modelo.
    console.warn(`⚠ No se pudo bajar el modelo de manos (${error.message}). Los gestos no funcionarán.`)
  }
}
console.log('mediapipe assets → public/mediapipe (wasm, hand_landmarker.task)')
