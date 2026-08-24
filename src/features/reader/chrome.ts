/** Recorrido hacia abajo que esconde las barras. */
const HIDE_TRAVEL = 12
/** Recorrido hacia arriba que las devuelve. Menos que el de esconder: pedirlas
 *  de vuelta tiene que costar menos que perderlas sin querer. */
const SHOW_TRAVEL = 8
/** Franja de arriba donde nunca se esconden: ahí todavía no se está leyendo. */
const TOP_ZONE = 80
/** Holgura para dar el final por alcanzado; el rebote del scroll no es exacto. */
const BOTTOM_SLACK = 8

export interface ChromeView {
  /** `scrollTop` del contenedor. */
  top: number
  /** `clientHeight`. */
  height: number
  /** `scrollHeight`. */
  total: number
}

export interface ChromeState {
  shown: boolean
  /** Punto desde el que se mide el recorrido. Se mueve en cada giro, así que
   *  volver atrás se cuenta desde donde se giró y no desde donde empezó el
   *  gesto: si no, tras bajar media página haría falta subirla entera para
   *  recuperar las barras. */
  pivot: number
}

export const CHROME_START: ChromeState = { shown: true, pivot: 0 }

/** Decide si las barras siguen a la vista. Función pura: el hook solo le pasa
 *  lo que acaba de leer del scroller y guarda lo que devuelve. */
export function nextChrome(state: ChromeState, view: ChromeView): ChromeState {
  const scrollable = view.total - view.height

  // Sin recorrido no hay forma de volver a sacarlas: se quedan.
  if (scrollable <= TOP_ZONE) return { shown: true, pivot: view.top }
  if (view.top <= TOP_ZONE || view.top >= scrollable - BOTTOM_SLACK) {
    return { shown: true, pivot: view.top }
  }

  const travel = view.top - state.pivot
  if (travel >= HIDE_TRAVEL) return { shown: false, pivot: view.top }
  if (travel <= -SHOW_TRAVEL) return { shown: true, pivot: view.top }
  return state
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
