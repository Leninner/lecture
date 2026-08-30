/** Franja de cada borde que **no** cuenta como centro, en fracción del lado.
 *  Los bordes son donde se apoyan los pulgares al sujetar el aparato y donde
 *  viven las propias barras: un toque ahí casi nunca quiere decir «enséñamelas».
 *  Queda un rectángulo central del 56 % del ancho y del alto, que es un blanco
 *  cómodo sin invadir lo que se toca sin querer. */
const EDGE = 0.22
/** Recorrido máximo para que el gesto siga contando como toque y no arrastre. */
export const TAP_SLOP = 10
/** Y duración máxima. Por debajo del `HOLD` de `useTouchSelect`, que es lo que
 *  hay que aguantar para empezar a subrayar: un dedo apoyado no puede ser las
 *  dos cosas, y entre los dos números queda un hueco donde no es ninguna. */
export const TAP_TIME = 260

export interface TapBox {
  width: number
  height: number
}

/** Si un punto —en coordenadas del propio lienzo de lectura— cae en la zona
 *  central que alterna las barras. Función pura: el hook solo le pasa lo que
 *  acaba de medir. */
export function inCenter(x: number, y: number, box: TapBox): boolean {
  if (box.width <= 0 || box.height <= 0) return false
  const fx = x / box.width
  const fy = y / box.height
  return fx > EDGE && fx < 1 - EDGE && fy > EDGE && fy < 1 - EDGE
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
