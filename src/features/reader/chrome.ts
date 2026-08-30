/** Franja de cada borde que **no** cuenta como centro, en fracción del lado.
 *  Deja un rectángulo central del 56 % del ancho y del alto para las barras,
 *  y a los lados dos columnas de esa misma anchura para pasar hoja donde la
 *  disposición pagina. Arriba y abajo no queda nada: ahí viven las propias
 *  barras y ahí es donde se agarra el aparato. */
const EDGE = 0.22
/** Recorrido máximo para que el gesto siga contando como toque y no arrastre. */
export const TAP_SLOP = 10
/** Y duración máxima: exactamente el `HOLD` de `useTouchSelect`, que es lo que
 *  hay que aguantar para empezar a subrayar. Los dos números se tocan a
 *  propósito, sin hueco entre medias: cuando eran distintos quedaba una franja
 *  de dedo apoyado que no era ninguna de las dos cosas, y un toque tranquilo
 *  —los hay— caía justo ahí y no pasaba de página ni marcaba nada. Quien pisa
 *  a quien en el límite lo decide el borrador, no el reloj: si aguantar acabó
 *  abriendo el popover, el toque ya no cuenta. */
export const TAP_TIME = 300

/** Lo que tarda el papel en pasar de hoja con un toque lateral.
 *
 *  La animación es nuestra y no el `behavior: 'smooth'` del navegador. No es
 *  capricho: ese tarda casi medio segundo en un salto de pantalla —tanto que
 *  el toque parece no haber entrado— y, sobre un contenedor con `scroll-snap`
 *  obligatorio, el propio encaje puede cortarlo a mitad y dejar el papel en la
 *  hoja de partida mientras el lector ya cree estar en la siguiente. Con una
 *  duración conocida, además, se sabe cuándo termina. */
export const TURN_MS = 220

export interface TapBox {
  width: number
  height: number
}

/** Qué pide un toque: las barras en el centro, y en los modos que paginan,
 *  pasar hoja por los lados. */
export type TapZone = 'back' | 'bars' | 'forward'

/** En qué zona del lienzo de lectura cae un punto, en coordenadas del propio
 *  lienzo. Función pura: el hook solo le pasa lo que acaba de medir.
 *
 *  @param paging Si la disposición pagina. Donde se lee en continuo los lados
 *  no significan nada —no hay «siguiente» que valga— y se quedan mudos, que es
 *  lo que hacían antes de existir esta función. */
export function zoneAt(x: number, y: number, box: TapBox, paging: boolean): TapZone | null {
  if (box.width <= 0 || box.height <= 0) return null
  // La franja de arriba y la de abajo no cuentan nunca, ni para pasar hoja:
  // ahí viven las barras y ahí es donde se agarra el aparato.
  const fy = y / box.height
  if (fy <= EDGE || fy >= 1 - EDGE) return null

  const fx = x / box.width
  if (fx > EDGE && fx < 1 - EDGE) return 'bars'
  if (!paging) return null
  return fx <= EDGE ? 'back' : 'forward'
}

/** Alto de la barra superior de móvil (`h-[46px]` en `ReaderMobileBar`). */
const BAR = 46
/** Alto mínimo del dock (`min-h-16` en `ReaderDock`), sin el recorte de abajo. */
const DOCK = 64

/** Lo que miden las barras superpuestas antes de haberlas podido medir.
 *
 *  Hace falta un valor bueno ya en el primer render: al abrir un documento el
 *  store pide saltar a la página guardada, y ese salto se calcula contra el
 *  layout de ese momento. Si los márgenes crecieran después, el salto se
 *  quedaría corto y la lógica de ancla conservaría fielmente el desfase, con
 *  la primera página naciendo debajo de la barra.
 *
 *  El recorte de abajo se lee de `--safe-bottom` porque `env()` no existe en
 *  JS; el `ResizeObserver` del shell corrige luego cualquier diferencia. */
export function nominalInsets(): { top: number; bottom: number } {
  const safe = getComputedStyle(document.documentElement).getPropertyValue('--safe-bottom')
  return { top: BAR, bottom: DOCK + (Number.parseFloat(safe) || 0) }
}
