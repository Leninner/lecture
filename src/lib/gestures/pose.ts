/** Medidas de una mano a partir de los 21 puntos que da MediaPipe. Todo se
 *  mide en proporciones de la propia mano —nunca en píxeles— para que valga
 *  igual con la mano cerca de la cámara que al fondo.
 *
 *  Índices: 0 muñeca · 1–4 pulgar · 5–8 índice · 9–12 corazón · 13–16 anular ·
 *  17–20 meñique. En cada dedo: base (MCP), PIP, DIP y punta. */

export interface Point {
  x: number
  y: number
  z?: number
}

const WRIST = 0
const MIDDLE_MCP = 9

const dist = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y)

/** El tamaño de la mano: muñeca a base del corazón. Sirve de unidad. */
export function handSize(points: readonly Point[]): number {
  return dist(points[WRIST]!, points[MIDDLE_MCP]!)
}

/** Caja de la mano en coordenadas normalizadas, con margen. */
export function handBox(points: readonly Point[], pad = 0.25): { x: number; y: number; w: number; h: number } {
  let x0 = 1
  let y0 = 1
  let x1 = 0
  let y1 = 0
  for (const p of points) {
    x0 = Math.min(x0, p.x)
    y0 = Math.min(y0, p.y)
    x1 = Math.max(x1, p.x)
    y1 = Math.max(y1, p.y)
  }
  const side = Math.max(x1 - x0, y1 - y0) * (1 + pad * 2)
  const cx = (x0 + x1) / 2
  const cy = (y0 + y1) / 2
  return { x: cx - side / 2, y: cy - side / 2, w: side, h: side }
}

/** Huesos de la mano, para dibujarla. */
export const BONES: ReadonlyArray<readonly [number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [0, 17], [17, 18], [18, 19], [19, 20],
]
