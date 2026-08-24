# Disposición de páginas

Poder elegir cómo se colocan las páginas del lector: scroll continuo (lo de
hoy), una página cada vez, doble página tipo libro, y swipe horizontal. Con
tablets contemplados, en vertical y en horizontal.

## Los cuatro modos

No son cuatro implementaciones. Son tres ejes de decisión y cuatro presets:

| Modo | Páginas por hueco | Eje | Snap | Disponible |
|---|---|---|---|---|
| `flow` | 1 | `y` | no | siempre |
| `page` | 1 | `y` | sí | siempre |
| `book` | 2 | `y` | no | `(min-width: 1024px)` |
| `swipe` | 1 | `x` | sí | siempre |

Visto así, `book` es el modo continuo emparejando hojas y `page` es el modo
continuo con huecos del alto de la ventana. Solo `swipe` cambia el eje.

`book` va sin snap a propósito: en escritorio, un pliego doble se lee haciendo
scroll como se lee el modo continuo. Un `book` con snap sería un quinto modo y
no lo pide nadie todavía.

En `book` la portada va suelta: 1, luego 2‑3, 4‑5. Como un libro físico.

## El motor de maquetación

Hoy `Layout` es `{ offsets[], heights[], widest, total }`: páginas sobre un eje
vertical. Pasa a ser huecos sobre un eje cualquiera.

```ts
export type LayoutMode = 'flow' | 'page' | 'book' | 'swipe'

interface Slot {
  /** Índices de página (0-based). Uno, o dos en `book`. */
  pages: number[]
  /** Posición en el eje principal. */
  offset: number
  /** Tamaño en el eje principal. */
  size: number
}

interface Layout {
  axis: 'y' | 'x'
  slots: Slot[]
  /** Extensión en el eje transversal. Era `widest`. */
  cross: number
  /** Total en el eje principal, márgenes incluidos. */
  total: number
  /** Índice de página → índice de hueco. Lo usan `goToPage`, la búsqueda y
   *  el cálculo de página actual. */
  slotOf: number[]
}
```

`buildLayout` es una función pura:

```ts
buildLayout(mode, {
  pageCount, sizes, baseSize, scale, pad, visible,
}): Layout
```

donde `visible` es el área útil del scroller ya descontadas las barras
superpuestas (`clientHeight − insets.top − insets.bottom`, y `clientWidth`).

**Tamaño de cada hueco:**

- `flow`: el alto de su página.
- `book`: el mayor alto de sus una o dos páginas.
- `page`: `max(alto de la página, visible.height)`. El `max` es lo que hace que
  al ampliar más allá del ajuste el hueco crezca con la hoja —y entonces el
  snap ya está apagado, ver más abajo—.
- `swipe`: `max(ancho de la página, visible.width)`.

Los huecos van separados por `GAP` (20 px) en los cuatro modos. En los modos
con snap ese hueco se ve como una franja de fondo al pasar de página, que es
información útil: se nota que te has movido.

**Márgenes.** `padding()` sigue devolviendo `{ x, top, bottom }` —los insets
son inherentemente de arriba y abajo, porque las barras lo son— y
`buildLayout` los reparte según el eje:

| | Eje principal | Eje transversal |
|---|---|---|
| `axis: 'y'` | `pad.top` … `pad.bottom` | `pad.x` a cada lado |
| `axis: 'x'` | `pad.x` a cada lado | `pad.top` … `pad.bottom` |

En `swipe` las barras siguen flotando arriba y abajo, así que el reparto
transversal tiene que llevar los insets. Por eso no basta con transponer.

**Cómo se coloca en el DOM.** El envoltorio absoluto deja de ser por página y
pasa a ser por hueco: con `axis: 'y'` lleva `inset-x-0` más `top`/`height`;
con `axis: 'x'`, `inset-y-0` más `left`/`width`. Dentro centra sus una o dos
páginas. `scroll-snap-align: start` vive en el hueco, que es la unidad que
tiene que encajar.

**El scroller ya tiene scroll en los dos ejes** —`overflow-auto` y un contenido
con `minWidth: 100%` y `width: contentWidth`— y eso no cambia. Es lo que
resuelve el zoom sin un caso especial: el snap actúa solo en el eje principal,
y al ampliar el eje transversal desborda y se navega libre, igual que hoy
desborda en horizontal al ampliar en modo continuo.

**`pageAt()` pasa a `slotAt()`** y la virtualización cuenta huecos. El ancla
mantiene su forma `{ index, fraction, gap }` pero `index` pasa a ser índice de
hueco.

`PageView`, la capa de subrayados, el anclaje de citas y `pageRegistry` no se
tocan: viven dentro de una página, y una página sigue siendo una página.

### La regla dura del refactor

En `flow`, `buildLayout` tiene que producir **los mismos números que hoy**:
mismos offsets, mismo `total`, mismo `cross`, mismas posiciones en el DOM. No
es una exigencia estética. Es lo que permite que los 251 tests E2E que ya pasan
sirvan de red durante el refactor, y lo que evita repetir la cadena de bugs del
ancla de la fase anterior (salto contra layout provisional → ancla que fija el
desfase → fracción que reescala el cromo).

Hay un test dorado dedicado a esto, ver «Pruebas».

## Estado y resolución

**Store nuevo `src/store/layout.ts`**, calcado a `theme.ts`: `pref` en
`localStorage` bajo `lecture-xi.layout`, con degradación silenciosa si el
storage está bloqueado (entonces la preferencia vale para la sesión y ya).

```ts
type LayoutPref = 'auto' | LayoutMode
```

El store guarda solo la preferencia. Un hook `useLayoutMode()` la resuelve
contra las media queries y la recorta a lo disponible. Es la misma separación
`pref` / `mode` que ya tiene el tema.

**La tabla de `auto`.** El corte no es el tamaño sino `(pointer: coarse)`: no
hay forma fiable de distinguir un tablet apaisado de una ventana de escritorio
pequeña, pero sí de saber si hay un dedo.

| Pantalla | `auto` resuelve a |
|---|---|
| Ratón (`pointer: fine`), cualquier tamaño | `flow` |
| Táctil, vertical | `page` |
| Táctil, horizontal, ≥1024 px | `book` |
| Táctil, horizontal, <1024 px | `page` |

En una frase: con dedo se pagina, con ratón se hace scroll, y si caben dos
hojas se ponen dos.

`swipe` nunca sale de `auto`. Que la app se pusiera sola en horizontal sería
una sorpresa desagradable; es opt‑in.

Esto **cambia el comportamiento por defecto en el teléfono**, de continuo a
paginado. Es deliberado y está aprobado: en un teléfono paginar es mejor —no
pierdes el sitio y cada hoja llena la pantalla— y quien prefiera continuo lo
elige una vez.

**Recorte.** Una preferencia `book` guardada en una pantalla de menos de
1024 px cae a `flow`, que es su pariente cercano: doble página es el modo
continuo emparejando hojas. Se recorta al resolver, no al guardar: girar el
tablet tiene que devolver `book` sin que el usuario vuelva a elegirlo.

```ts
resolveLayout(pref, { coarse, portrait, width }): LayoutMode
```

Función pura, dirigida por tabla, probada como tal.

**La forma llega al store del lector.** `fitScale` necesita saber cuántas
páginas caben en un hueco y en qué eje. `useReader` gana un campo
`shape: { axis, perSlot }` con su `setShape`, publicado desde `Reader.tsx` con
lo que devuelve `useLayoutMode()`. Es el mismo patrón que `insets`.

Y como con `insets`, **el valor con el que nace el store tiene que ser el
bueno**: `resolveLayout` es puro y síncrono sobre media queries, así que el
store lo siembra en el módulo igual que hoy siembra `nominalInsets()`. Si la
forma llegara un fotograma tarde, la escala inicial se calcularía contra la
forma equivocada y el salto a la página guardada aterrizaría mal — que es
exactamente el bug que costó tres iteraciones la fase pasada.

## Ajuste y zoom

**`fitScale` recibe la forma.** Con dos páginas por hueco, el ancho disponible
por hoja es `(space.width − GAP) / 2`.

**Entrar en un modo con snap fija `fit: 'page'`.** Es para lo que sirve el
modo: con `fit: 'width'` la hoja desborda en vertical, el snap se apaga solo
(regla siguiente) y el modo no hace nada. Salir del modo no restaura nada; el
ajuste se vuelve a elegir si hace falta.

**El snap se apaga solo al ampliar:**

```
snapping = modeHasSnap && scale <= fitScale('page', …) + 0.001
scrollSnapType = snapping ? `${axis} mandatory` : 'none'
```

Mientras la página cabe, encaja y se pasa de una en una. En cuanto amplías por
encima de eso te mueves libre por la hoja; al volver al ajuste, vuelve a
encajar. Una regla, sin modo oculto.

**Los ajustes programáticos tienen que desactivar el snap.** Con
`scroll-snap-type: mandatory`, asignar `scrollTop`/`scrollLeft` a mano se
re‑encaja solo y el destino se pierde. Tanto la restauración del ancla como
`goToPage` deben: poner `scroll-snap-type: none`, asignar, y restaurar el valor
en el frame siguiente (`requestAnimationFrame`). Es un detalle que cuesta una
tarde si no está escrito.

## Navegación

**El salto y las barras.** En los modos con snap el hueco mide el área
*visible*, no el scroller: en móvil las barras flotan encima. Lo resuelve
`scroll-padding` en el scroller, alimentado con los insets:
`scroll-padding-top: insets.top; scroll-padding-bottom: insets.bottom`. Con
eso, `scroll-snap-align: start` deja el hueco justo debajo de la barra.

Solo aplica con `axis: 'y'`. En `swipe` el snap es horizontal y las barras son
horizontales, así que no le afectan.

**El destino de `goToPage`** pasa a calcularse sobre el hueco:

| | Destino |
|---|---|
| `flow`, `book` | `scrollTop = slot.offset − INSET − insets.top` (lo de hoy) |
| `page` | `scrollTop = slot.offset − insets.top` |
| `swipe` | `scrollLeft = slot.offset` |

En un modo que encaja, los 8 px de aire de `INSET` rompen el encaje. Se quitan.

`swipe` no resta nada: su eje principal es horizontal y los insets son
verticales, así que no le afectan. Es el mismo motivo por el que el
`scroll-padding` de arriba solo aplica con `axis: 'y'`. La regla general es
«resta el inset del eje principal», y en horizontal ese inset es cero.

**La página actual** deja de ser una heurística donde puede: en modos con snap
es el hueco encajado —el más cercano a la posición de scroll del eje principal
más el inset de ese eje: `scrollTop + insets.top` en `page`, `scrollLeft` a
secas en `swipe`—, exacto. En `flow` y `book` sigue la regla del 35 % de la
ventana. En `book` manda la hoja izquierda, o sea la primera del hueco.

**Teclado.** `←`/`→` hoy hacen `goToPage(page ± 1)`. Pasan a moverse por
huecos, así que en `book` avanzan un pliego entero en vez de media cara. En los
otros tres modos el comportamiento es idéntico al de hoy.

Los saltos que ya existen —miniaturas, índice, campo de página, búsqueda,
paleta— siguen entrando por `goToPage` y funcionan vía `slotOf` sin tocarse.

## Interfaz

Un `Segmented` en Ajustes junto a Tema, con cinco valores: Automático,
Continuo, Una página, Libro, Swipe. «Libro» aparece deshabilitado con su
motivo cuando la pantalla no llega a 1024 px.

Comandos en la paleta, uno por modo, siguiendo el patrón de `commands.ts`.

Nada nuevo en la toolbar del lector, que ya va soltando controles según encoge
la ventana (`hidden lg:contents`).

**Hueco conocido:** la feature es más útil en el teléfono y ahí es donde peor
se alcanza —Ajustes está a dos toques y la paleta es un atajo de teclado—. Se
deja fuera de la v1 a propósito: todavía no se sabe en qué modo se queda la
gente, y un control en el dock es difícil de quitar una vez puesto. Se revisita
cuando haya uso real.

## Archivos

| Archivo | Cambio |
|---|---|
| `src/features/reader/layout.ts` *(nuevo)* | `buildLayout`, `slotAt`, tipos `Slot`/`Layout`/`LayoutMode`. Puro, sin React |
| `src/store/layout.ts` *(nuevo)* | Preferencia persistida y `resolveLayout` |
| `src/features/reader/useLayoutMode.ts` *(nuevo)* | Resuelve preferencia + media queries → modo, y publica la forma |
| `src/features/reader/PageList.tsx` | Consume huecos en vez de páginas: virtualización, ancla, `measure`, salto, colocación en el DOM, snap |
| `src/store/reader.ts` | `shape` + `setShape` sembrados en el módulo; `fitScale` recibe la forma; `goToPage` por hueco |
| `src/features/reader/useShortcuts.ts` | `←`/`→` por hueco |
| `src/features/reader/commands.ts` | Comandos de disposición |
| `src/features/settings/Settings.tsx` | El `Segmented` |
| `README.md` | Sección nueva, como el resto |

## Pruebas

El corazón es una función pura, así que casi todo cae en unitarias.

**Unitarias (`tests/unit/`, vitest):**

- `buildLayout`: offsets acumulados, emparejado con portada suelta, eje `x` en
  `swipe`, huecos del alto visible en `page`, `slotOf` correcto, reparto de
  márgenes por eje.
- **Test dorado:** `buildLayout('flow', …)` da exactamente los mismos números
  que el algoritmo actual, sobre un conjunto de entradas que incluya páginas de
  altos distintos y medidas todavía desconocidas (`sizes[i] === null`). Es la
  red del refactor.
- `resolveLayout`: la tabla de `auto` completa y el recorte de `book`, dirigido
  por tabla.
- El predicado de snap: encendido mientras la página cabe, apagado al ampliar.

**E2E (`tests/disposicion.spec.ts`, Playwright):**

- `page`: tras un scroll, la página queda encajada en el borde visible.
- `swipe`: el desplazamiento es horizontal y el número de página cambia.
- `book`: a ≥1024 px hay dos `.pdf-page` lado a lado; por debajo, una.
- Cambiar el ajuste en Ajustes se nota al volver al lector.
- Un salto desde miniaturas deja la página bajo la barra en cada modo,
  reutilizando la comprobación de la fase anterior.

**Los 251 E2E existentes** son el guardián de que `flow` no se movió, y tienen
que seguir en verde. Hay 5 fallos preexistentes documentados (portapapeles en
Firefox/WebKit, offline en WebKit, arrastre del bottom sheet en Firefox) más
uno intermitente (`library.spec.ts` en WebKit); no cuentan.

## Fuera de alcance

Dicho explícitamente, para que no se cuele:

- Disposición por documento. La preferencia es por dispositivo. Si más adelante
  hace falta, es `db.version(2)` y su propio spec.
- Pinch‑to‑zoom.
- Escritura RTL o vertical.
- `book` con snap.
- El cromo en tablet: que el sidebar (212 px) y el panel (312 px) dejen de
  robar ancho en vertical. **Es un problema real y presente** —en un iPad
  vertical de 820 px, con los dos abiertos quedan 296 px de papel— pero es la
  feature «vistas», no esta. Va con su spec.
- Un control rápido de disposición dentro del lector.

## Decisiones registradas

Por si alguien las cuestiona más adelante, con su motivo:

1. **Un solo `PageList` generalizado, no un componente aparte.** Un `PagedView`
   separado parecía más seguro y es al revés: duplicaría exactamente el código
   difícil del repo —virtualización, ancla de scroll, página actual, salto de
   búsqueda—, y habría dos anclas que arreglar cada vez.
2. **No hacerlo en CSS.** `PageList` se sostiene en que el JS calcula las
   posiciones absolutas para que la barra de scroll no mienta y la
   virtualización sepa qué pintar. Si el CSS coloca y el JS calcula, dejan de
   estar de acuerdo en cuanto una página tiene un alto distinto al supuesto.
3. **`(pointer: coarse)` y no el ancho** para decidir `auto`. El ancho no
   distingue un tablet de una ventana pequeña.
4. **Snap que se apaga al ampliar**, en vez de forzar que la página quepa
   siempre. Forzarlo dejaría un libro escaneado ilegible en un teléfono.
