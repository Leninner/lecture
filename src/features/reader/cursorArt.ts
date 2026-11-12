import type { PointerStyle } from '../../store/cursor'

/** La flecha y la I de texto, dibujadas en una caja de 24 × 24. Se generan en
 *  SVG y no se sirven como archivos: hacen falta en cinco pieles y a cualquier
 *  tamaño, y un data URI no sale del origen ni necesita red. */
const ARROW = 'M4 2.5L4 19L8.3 15L11.3 21.6L14 20.4L11.1 14L17 14Z'
const IBEAM =
  'M8.5 3.5Q12 3.5 12 6Q12 3.5 15.5 3.5M12 6V18M8.5 20.5Q12 20.5 12 18Q12 20.5 15.5 20.5'

export type CursorShape = 'arrow' | 'text'

/** El punto que hace clic, en la caja de 24. */
const HOTSPOT: Record<CursorShape, { x: number; y: number }> = {
  arrow: { x: 4, y: 2.5 },
  text: { x: 12, y: 12 },
}

const BASE = 24
/** Los navegadores ignoran los cursores de más de 128 px. */
const MAX_PX = 128

/** El puntero no cambia con el tema: es el mismo en claro y en oscuro, igual
 *  que el del sistema. El invertido se pinta en blanco y lo invierte la capa
 *  que lo dibuja, con `mix-blend-mode: difference`. */
const SKINS: Record<Exclude<PointerStyle, 'system'>, { fill: string; out: string; w: number }> = {
  classic: { fill: '#111111', out: '#ffffff', w: 1.4 },
  contrast: { fill: '#ffe066', out: '#111111', w: 2 },
  accent: { fill: '#1e9e5a', out: '#ffffff', w: 1.4 },
  invert: { fill: '#ffffff', out: 'none', w: 0 },
}

export const cursorPx = (size: number): number => Math.min(MAX_PX, Math.round(BASE * size))

export function cursorSvg(
  shape: CursorShape,
  skin: Exclude<PointerStyle, 'system'>,
  size: number,
): string {
  const { fill, out, w } = SKINS[skin]
  const px = cursorPx(size)
  let body: string
  if (shape === 'arrow') {
    body = `<path d="${ARROW}" fill="${fill}" stroke="${out}" stroke-width="${w}" stroke-linejoin="round"/>`
  } else {
    const halo =
      out === 'none'
        ? ''
        : `<path d="${IBEAM}" fill="none" stroke="${out}" stroke-width="${3 + w * 2}" stroke-linecap="round"/>`
    body = `${halo}<path d="${IBEAM}" fill="none" stroke="${fill}" stroke-width="${skin === 'invert' ? 2.6 : 2}" stroke-linecap="round"/>`
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 24 24">${body}</svg>`
}

export const cursorDataUri = (svg: string): string =>
  `data:image/svg+xml,${encodeURIComponent(svg)}`

/** Valor listo para `cursor:`. El punto caliente se escala con el dibujo y se
 *  redondea, porque CSS solo admite enteros ahí. */
export function cursorValue(
  shape: CursorShape,
  skin: Exclude<PointerStyle, 'system'>,
  size: number,
): string {
  const px = cursorPx(size)
  const k = px / BASE
  const hot = HOTSPOT[shape]
  const fallback = shape === 'arrow' ? 'default' : 'text'
  const uri = cursorDataUri(cursorSvg(shape, skin, size))
  return `url("${uri}") ${Math.round(hot.x * k)} ${Math.round(hot.y * k)}, ${fallback}`
}

/** El punto caliente en píxeles, para la capa que dibuja el invertido. */
export function hotspotPx(shape: CursorShape, size: number): { x: number; y: number } {
  const k = cursorPx(size) / BASE
  return { x: HOTSPOT[shape].x * k, y: HOTSPOT[shape].y * k }
}
