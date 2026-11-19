import type { HandLandmarker } from '@mediapipe/tasks-vision'
import type { Point } from './pose'

/** Cámara + modelo de manos, todo local. Los assets los copia
 *  `scripts/sync-mediapipe-assets.mjs` a `public/mediapipe`: como con pdf.js,
 *  nada de CDN y ni un fotograma sale del dispositivo.
 *
 *  La batería manda en cada decisión de aquí:
 *  - 320×240: para encontrar una mano sobra, y es una décima parte de 720p.
 *  - Ritmo adaptativo: ~15 fps con una mano a la vista, ~3 fps sin ella. Casi
 *    todo el rato se está leyendo, no haciendo gestos.
 *  - Hasta dos manos, para quedarse con la que lee aunque asome la otra. El
 *    modelo se carga una vez por sesión. */

export const ACTIVE_MS = 66
export const IDLE_MS = 320
/** Cuánto se sigue a ritmo alto después de perder la mano: si vuelve enseguida
 *  —salió del cuadro un momento— no hay que esperar al siguiente vistazo. */
const LINGER_MS = 1500

export type TrackerError = 'denied' | 'nocamera' | 'unsupported' | 'model'

export class TrackerFailure extends Error {
  readonly code: TrackerError
  constructor(code: TrackerError) {
    super(code)
    this.code = code
  }
}

const asset = (path: string) => new URL(`mediapipe/${path}`, document.baseURI).href

let landmarker: Promise<HandLandmarker> | null = null

async function create(): Promise<HandLandmarker> {
  // Import dinámico: los 300 KB del bundle de MediaPipe solo bajan si alguien
  // enciende los gestos, no al abrir cualquier PDF.
  const { FilesetResolver, HandLandmarker } = await import('@mediapipe/tasks-vision')
  const fileset = await FilesetResolver.forVisionTasks(asset('wasm'))
  const options = (delegate: 'GPU' | 'CPU') => ({
    baseOptions: { modelAssetPath: asset('hand_landmarker.task'), delegate },
    runningMode: 'VIDEO' as const,
    numHands: 2,
    minHandDetectionConfidence: 0.6,
    minHandPresenceConfidence: 0.6,
    minTrackingConfidence: 0.5,
  })
  try {
    return await HandLandmarker.createFromOptions(fileset, options('GPU'))
  } catch {
    // Sin WebGL2 utilizable la GPU no arranca; en CPU va igual, gastando más.
    return HandLandmarker.createFromOptions(fileset, options('CPU'))
  }
}

function loadModel(): Promise<HandLandmarker> {
  if (!landmarker) {
    landmarker = create().catch((error: unknown) => {
      landmarker = null
      throw error
    })
  }
  return landmarker
}

/** Cómo llama MediaPipe a la mano. Ojo: lo decide como si la imagen viniera en
 *  espejo, así que con una webcam puede llamar «Left» a la derecha. Por eso
 *  no se traduce: se aprende cuál es la de quien graba y se compara con eso. */
export type HandLabel = 'Left' | 'Right'

export interface TrackedHand {
  /** Los 21 puntos en espejo (x crece hacia la derecha de quien lee). */
  points: Point[]
  /** Los mismos en 3D y en metros, también en espejo. */
  world: Point[] | null
  label: HandLabel
  score: number
}

/** La mano que lee: la de la etiqueta aprendida si la hay; si no se sabe
 *  aún, la más grande en la imagen, que suele ser la que está delante. */
export function chooseHand(hands: readonly TrackedHand[], label: HandLabel | null): TrackedHand | null {
  if (label) {
    let best: TrackedHand | null = null
    for (const h of hands) if (h.label === label && (!best || h.score > best.score)) best = h
    return best
  }
  let best: TrackedHand | null = null
  let size = -1
  for (const h of hands) {
    const xs = h.points.map((p) => p.x)
    const ys = h.points.map((p) => p.y)
    const area = (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys))
    if (area > size) {
      size = area
      best = h
    }
  }
  return best
}

/** La etiqueta que más se repite en una grabación. */
export function majorityLabel(labels: readonly HandLabel[]): HandLabel | null {
  if (labels.length === 0) return null
  const right = labels.filter((l) => l === 'Right').length
  return right * 2 >= labels.length ? 'Right' : 'Left'
}

export interface TrackerHandlers {
  /** Las manos a la vista (puede ser ninguna). `t` es `performance.now()`. */
  onFrame: (t: number, hands: TrackedHand[]) => void
}

export interface Tracker {
  stream: MediaStream
  stop: () => void
}

export async function startTracker({ onFrame }: TrackerHandlers): Promise<Tracker> {
  if (!navigator.mediaDevices?.getUserMedia) throw new TrackerFailure('unsupported')

  let stream: MediaStream
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: 'user',
        width: { ideal: 320 },
        height: { ideal: 240 },
        frameRate: { ideal: 15, max: 20 },
      },
    })
  } catch (error) {
    const name = (error as DOMException | undefined)?.name
    if (name === 'NotAllowedError' || name === 'SecurityError') throw new TrackerFailure('denied')
    throw new TrackerFailure('nocamera')
  }

  const stopStream = () => stream.getTracks().forEach((track) => track.stop())

  let model: HandLandmarker
  try {
    model = await loadModel()
  } catch {
    stopStream()
    throw new TrackerFailure('model')
  }

  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.srcObject = stream
  try {
    await video.play()
  } catch {
    stopStream()
    throw new TrackerFailure('nocamera')
  }

  let stopped = false
  let timer = 0
  let lastSeen = -Infinity
  let lastTime = -1

  const tick = () => {
    if (stopped) return
    const now = performance.now()
    const hands: TrackedHand[] = []
    // El modelo exige marcas de tiempo crecientes, y sin fotograma nuevo no
    // hay nada que mirar.
    if (video.readyState >= 2 && video.currentTime !== lastTime) {
      lastTime = video.currentTime
      try {
        const result = model.detectForVideo(video, now)
        result.landmarks.forEach((hand, i) => {
          if (hand.length < 21) return
          const w = result.worldLandmarks[i]
          const category = result.handedness[i]?.[0]
          hands.push({
            points: hand.map((p) => ({ x: 1 - p.x, y: p.y, z: p.z })),
            world: w && w.length >= 21 ? w.map((p) => ({ x: -p.x, y: p.y, z: p.z })) : null,
            label: category?.categoryName === 'Left' ? 'Left' : 'Right',
            score: category?.score ?? 0,
          })
        })
        if (hands.length > 0) lastSeen = now
      } catch {
        hands.length = 0
      }
      onFrame(now, hands)
    }
    const busy = now - lastSeen < LINGER_MS
    timer = window.setTimeout(tick, busy ? ACTIVE_MS : IDLE_MS)
  }
  tick()

  return {
    stream,
    stop: () => {
      stopped = true
      window.clearTimeout(timer)
      video.pause()
      video.srcObject = null
      stopStream()
    },
  }
}
