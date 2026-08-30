# Lecture XI

Lee y anota PDFs en el navegador. Sin cuenta, sin servidor. Se puede instalar
como aplicación y funciona entera sin conexión.

Todo —documentos y anotaciones— vive en IndexedDB en el propio dispositivo.
Lo único que sale de aquí es el texto que se manda a traducir, y solo al
pulsarlo: leer, anotar, buscar y exportar no generan ni una petición fuera del
propio origen, y hay un test que lo comprueba.

## Desarrollo

```bash
pnpm install
pnpm dev        # copia los assets de pdf.js y arranca Vite
pnpm build
pnpm test       # Playwright contra el build de producción
```

Solo pnpm. Las versiones van fijadas exactas: pdf.js rompe el render entre
minors.

## Estructura

```
src/lib/        datos y PDF: esquema Dexie, capa pdf.js, texto, búsqueda, formato
src/store/      estado global (zustand): tema, cola de importación, ruta, lector
src/components/ primitivas de UI compartidas
src/features/   pantallas: biblioteca, lector y ajustes
design/         el design original del que sale el sistema visual
tests/          Playwright + PDFs de prueba (normal, con índice, protegido,
                dañado, escaneado)
```

La navegación va en el hash (`#/leer/<id>`): la PWA se sirve desde cualquier
subdirectorio y no necesita reescrituras de servidor. El lector entra por un
`import` perezoso, así que pdf.js solo se descarga al abrir un documento.

## Modelo de datos

Todo registro lleva `id` (uuid v4), `createdAt`, `updatedAt`, `deviceId` y
`deleted`. Nunca se borra físicamente: dar de baja marca `deleted: true` y
libera el blob. Está pensado así para poder añadir sync CRDT más adelante sin
migrar nada.

`deleted` no se indexa a propósito — IndexedDB no admite booleanos como clave.

## Lector

Cada página es un `<canvas>` con la capa de texto de pdf.js encima: el dibujo
lo pinta el lienzo y el texto real —invisible— queda seleccionable y
buscable justo sobre los trazos. Solo se renderizan las páginas visibles ±2;
el resto son huecos de la altura correcta para que la barra de scroll no
mienta. Al hacer zoom se dibuja en un lienzo aparte y se copia al terminar,
de modo que la página nunca parpadea en blanco.

De `pdf_viewer.css` (160 kB) solo se porta lo que necesita `TextLayer`, en
`src/index.css`. En tema oscuro el lienzo se invierte con un filtro CSS —el
texto y los subrayados van por encima y no lo sufren—, como en el design.

La posición (`lastPage` y `progress`) se guarda con retardo y al cerrar la
pestaña. La contraseña de un PDF protegido no se guarda nunca: el archivo
sigue cifrado en IndexedDB y el lector vuelve a pedirla en cada apertura.

Atajos: `⌘K` paleta de comandos · `⌘\` panel lateral · `⌘J` anotaciones ·
`⌘F` buscar · `⌘±`/`⌘0` zoom · `←`/`→` hueco · `1`–`5` color. Del scroll
(flechas, espacio, av pág, inicio/fin) se encarga el navegador: el contenedor
se lleva el foco al abrir. `←`/`→` avanzan un hueco, así que en doble página
pasan un pliego entero en vez de media cara.

`1`–`5` solo hacen algo cuando hay a qué aplicarlo —con el popover abierto o
sobre la anotación elegida—; nunca cambian un ajuste invisible. Con la paleta
delante, los atajos del lector se callan.

## Sesión de lectura

Con un documento abierto la pantalla no se apaga. No hay ajuste ni botón: leer
*es* el caso en el que nadie toca el cristal durante minutos. El lock se pide al
abrir y se suelta al salir; el navegador lo suelta también al ocultar la
pestaña y **no lo devuelve al volver**, así que se vuelve a pedir en cada
`visibilitychange`. No se mira `sentinel.released`: la spec no promete que la
bandera esté puesta ya cuando llega el aviso. Donde no existe la API —iOS por
debajo de Safari 16.4, Firefox por debajo de 126— simplemente no ocurre.

En el teléfono las barras se alternan con un **toque en el centro** del papel:
un rectángulo del 56 % del ancho y del alto, que deja fuera los bordes donde se
apoyan los pulgares al sujetarlo y donde viven las propias barras. Antes iban
con el scroll —se escondían al bajar, volvían al subir— y eso las convertía en
un efecto secundario de leer: bastaba corregir media línea hacia arriba para
tenerlas otra vez encima del texto. Un toque es una decisión, y solo ocurre
cuando se ha tomado. Cuenta como toque por debajo de 10 px de recorrido y de
300 ms, que son exactamente los que hay que aguantar para empezar a subrayar.
Los dos números se tocan a propósito, sin hueco entre medias: cuando eran
distintos quedaba una franja de dedo apoyado que no era ninguna de las dos cosas
—ni pasaba hoja ni marcaba—, y un toque tranquilo, que los hay, caía justo ahí y
parecía que la app no respondía. Quién manda en el límite lo decide el borrador
abierto y no el reloj: si aguantar acabó sacando el popover, el toque ya no
cuenta. Las columnas de los lados están mudas
aquí, pero no en los modos que paginan: ahí pasan hoja, y se cuentan más abajo.
En escritorio no se mueven.

Escondidas van con `translateY`, no fuera del flujo. Quitarlas cambiaría el alto
del scroller, su `ResizeObserver` llamaría a `setSpace` y con «Página» se
repintarían todas las páginas visibles a otra escala. Superpuestas, la caja del
scroller no se mueve nunca; el papel les reserva hueco con márgenes asimétricos,
y el alto de las barras se **mide** en vez de escribirse a mano porque el dock
lleva `env(safe-area-inset-bottom)` dentro. El valor con el que nace el store es
el nominal —incluido ese recorte, leído de `--safe-bottom`, que en JS no se
puede resolver—: al abrir, el salto a la página guardada se calcula contra el
layout de ese momento, y unos márgenes que crecieran después dejarían la primera
página debajo de la barra.

Por eso el ancla de scroll separa dos cosas: `fraction` es contenido y escala
con el zoom, `gap` es cromo y va en píxeles. Una barra de 46 px mide 46 px a
cualquier escala; guardar ese hueco como fracción del alto de página lo
encogería al asentarse el zoom, y la página aterrizaría medio tapada.

## Disposición de las páginas

Cuatro modos, que no son cuatro implementaciones sino tres ejes de decisión:

| Modo | Páginas por hueco | Eje | Snap | Disponible |
|---|---|---|---|---|
| Continuo | 1 | vertical | no | siempre |
| Una página | 1 | vertical | sí | siempre |
| Libro | 2 | vertical | no | desde 1024 px |
| Swipe | 1 | horizontal | sí | siempre |

Visto así, «libro» es el continuo emparejando hojas y «una página» es el
continuo con huecos del alto de la ventana. Solo swipe cambia el eje. La
portada va suelta —1, luego 2-3, 4-5— como en un libro físico.

`buildLayout` (en `layout.ts`) coloca las páginas en **huecos** sobre un eje y
es pura: todo lo que necesita entra por parámetro y nada mira al DOM. En modo
continuo produce exactamente los mismos números que producía `PageList` antes
de generalizarse, y hay un test dorado que lo comprueba contra el algoritmo
viejo; es lo que deja que la suite E2E existente haga de red.

Los insets no se transponen al girar el eje: las barras son de arriba y abajo
siempre, así que en swipe pasan al eje transversal y ahí siguen contando.

**La preferencia** vive en `localStorage`, como el tema, con un «Auto» que se
resuelve contra la pantalla. El corte no es el tamaño sino `(pointer: coarse)`:
no hay forma fiable de distinguir un tablet apaisado de una ventana pequeña,
pero sí de saber si hay un dedo. Con dedo se pagina, con ratón se hace scroll,
y si caben dos hojas se ponen dos. Swipe nunca sale de «Auto»: que la app se
pusiera sola en horizontal sería una sorpresa desagradable. Un «libro» guardado
en una pantalla estrecha cae a continuo, y se recorta al resolver y no al
guardar, para que girar el tablet lo devuelva sin volver a elegirlo.

**El zoom y el snap.** Mientras la página cabe, encaja; al ampliar por encima
del ajuste el snap se apaga y te mueves libre por la hoja. El scroller tiene
recorrido en los dos ejes, así que no hace falta ningún caso especial. Entrar
en un modo que encaja fija «Página»: con «Ancho» la hoja desbordaría, el snap
se apagaría solo y el modo no haría nada.

Con `scroll-snap: mandatory`, asignar la posición a mano se re-encaja sola, así
que cada ajuste programático apaga el snap, asigna, y lo devuelve en el frame
siguiente. El valor pretendido se guarda en una ref y **no se lee del DOM**:
dos llamadas en el mismo frame —el ancla y el salto pueden coincidir— harían
que la segunda guardase el «none» de la primera y lo dejase apagado para
siempre.

Que el hueco encaje bajo la barra y no bajo el borde del scroller lo resuelve
`scroll-padding`, alimentado con los insets. Solo aplica en vertical: en swipe
el snap es lateral y las barras son horizontales.

**Pasar hoja con el dedo.** Donde hay dedo y la disposición pagina —swipe, una
página o libro, salga de haberlo elegido o de que «Auto» lo resuelva así— el
papel se reparte en tres columnas: el centro alterna las barras y los lados pasan hoja adelante y atrás,
un hueco cada vez, que en libro es el pliego entero. Arriba y abajo no cuenta
nada, ni para pasar hoja: ahí viven las barras y ahí es donde se agarra el
aparato. En continuo se quedan mudas: ahí no hay «siguiente» que valga. Las
zonas se miden sobre el lienzo de lectura, no sobre la ventana:
con el panel lateral abierto el papel no empieza en el borde de la pantalla.
Con ratón nada de esto aplica; en escritorio se lee con scroll y ya están las
flechas.

El salto del toque va **animado** y el del índice no. Pasar hoja con el dedo
quiere ver moverse el papel para saber hacia dónde va; saltar a un capítulo
quiere estar ya ahí. La animación es nuestra —220 ms con frenada al llegar— y no
el `behavior: 'smooth'` del navegador, por dos motivos. El primero es que ese
tarda casi medio segundo en un salto de pantalla, tanto que el toque parece no
haber entrado. El segundo es que sobre un contenedor con `scroll-snap`
obligatorio el propio encaje puede cortarlo a mitad y dejar el papel en la hoja
de partida mientras el lector ya se cree en la siguiente. Por eso el snap se
apaga mientras dura y vuelve al terminar, igual que en los saltos secos:
devolverlo no mueve nada, porque el destino *es* un punto de encaje. Si el papel
se mueve por su cuenta a media hoja —un dedo que lo agarra— la animación se
aparta, y `prefers-reduced-motion` la deja en un salto seco.

Mientras dura, la página es la de **destino** y no la que se ve de camino, y el
toque siguiente sale de ese destino y no de lo que hay en pantalla. Sin eso dos
toques seguidos se pisan: el segundo saldría de la página de partida —que a
media animación es la que todavía se ve— y volvería a pedir la misma. La marca
se suelta con un plazo, porque la animación puede no llegar nunca: basta con
agarrar el papel a mitad de camino. El plazo se cuenta desde la duración de la
animación, que ahora se sabe; cuando era un número al aire y la animación la
ponía el navegador, un aparato lento la estiraba por encima y el testigo se
soltaba con el papel todavía en camino: a partir de ahí el lector se creía una
hoja donde no estaba y el toque siguiente saltaba dos.

Y sobre táctil, los huecos de los modos que encajan llevan
`scroll-snap-stop: always`. Es lo que convierte un impulso en una hoja y no en
diez: sin él el navegador deja correr la inercia y encaja donde caiga, que con
un gesto medio rápido son diez páginas más allá. Con ratón no se pone, porque
obligaría a dar un golpe de rueda por página.

## Anotaciones

Al soltar una selección aparece el popover: cinco colores, nota y copiar.
Pulsar un subrayado ya hecho lo reabre para recolorearlo o quitarlo. El panel
derecho (312 px, o bottom sheet arrastrable en móvil) agrupa por página y
filtra por texto y por color; se abre solo al entrar en un documento que ya
traía anotaciones, para no robarle ancho de papel a quien no anota.

**Anclaje.** Guardar una anotación no guarda una posición, guarda una cita:
`quote` más 32 caracteres de `prefix` y `suffix`, los offsets sobre el texto
concatenado de la página (el de `getPageText`) y los rectángulos normalizados
0–1. Al abrir se re-ancla en cascada: primero los offsets, comprobando que el
texto que hay ahí sigue siendo la cita; si no, se busca `prefix + quote +
suffix` degradando el contexto hasta la cita sola; y si tampoco, se cae a los
rectángulos y la anotación se marca huérfana —se pinta en gris con un aviso,
nunca desaparece ni miente sobre el texto de debajo—. Re-anclar no reescribe
los offsets: buscar en una página cuesta un `indexOf`, y tocar el registro
ensuciaría `updatedAt`, que es lo que el panel enseña como «hace 4 min».

Una selección que cruza dos páginas se parte en **una anotación por página**.
Son capas de texto distintas y cada trozo se ancla contra su propio texto;
recortar a la primera perdería, sin avisar, la mitad de lo que se marcó.

**Cómo se pinta.** Un SVG por página, entre el lienzo y la capa de texto: por
encima del dibujo para que el filtro del tema oscuro no lo toque, por debajo
del texto para que se siga pudiendo seleccionar. Las letras están *dentro* del
lienzo, así que en claro un color opaco encima las taparía: la capa se mezcla
en `multiply`, que es justo lo que hace un rotulador sobre papel. En oscuro los
colores ya son velos translúcidos y mezclar los quemaría. Los puntos del
popover y las barritas del panel usan el color sólido (`--dot-1..5`): no van
sobre la hoja y no se atenúan.

**Con el dedo.** En una pantalla táctil la selección del sistema no sirve para
leer: mantener el dedo sobre el texto saca la lupa, que tapa justo el renglón
que se está marcando, y entrega el gesto a unos tiradores pensados para un
campo de formulario. Donde el puntero es grueso (`pointer: coarse`) la capa de
texto se declara inseleccionable —es lo único que apaga la lupa, los tiradores
y el menú de sistema— y el gesto se reconstruye entero: mantener 300 ms para
empezar, arrastrar para extender, soltar para que salga el mismo popover que en
escritorio. Un arrastre sin mantener sigue siendo pasar página.

Va por palabras y no por caracteres, como la nativa cuando se arrastra: el dedo
tapa el renglón y no tiene la puntería del cursor. El renglón se busca contra
las cajas de los divs de la capa de texto —medidas una vez por gesto, porque
mientras se arrastra nada se recoloca— y el carácter dentro del renglón se
encuentra midiendo por bisección dónde cae el cursor: siete medidas. Ni
`caretRangeFromPoint`, que no se llama igual en todos los navegadores y falla
en cuanto el punto cae en el hueco entre dos spans, ni una regla de tres sobre
el ancho, porque pdf.js estira cada span con un `scaleX` distinto para cuadrar
con el PDF.

Sin texto seleccionable el navegador tampoco pinta nada, así que los renglones
marcados se dibujan a mano en una capa propia (`.sel-layer`), con el mismo
`multiply` que los subrayados y reciclando los divs en vez de crearlos y
tirarlos en cada fotograma: pasar eso por el store repintaría la lista de
páginas entera sesenta veces por segundo. Cerca de los bordes el papel corre
solo mientras se arrastra, o no se podría marcar nada más largo que la pantalla.

Y en los dos extremos quedan **tiradores**: una barrita en el borde del renglón
con una bolita fuera de él —encima en el de inicio, debajo en el de fin— para
poder agarrarla sin que el dedo tape la palabra que se está ajustando. Sin ellos,
afinar una selección hecha con el pulgar obliga a rehacerla entera, que es
precisamente lo que ir por palabras no arregla: el dedo tapa el renglón y casi
nunca cae donde uno quería. Agarrar uno arranca ya marcando, sin volver a
esperar los 300 ms —eso se paga una vez, al decidir que se quiere marcar—, y el
extremo que se arrastra pasa a ser la cabeza mientras el otro se queda de ancla,
así que se estira y se recorta por los dos lados. El popover se va de camino,
porque agarrar es una pulsación fuera de él, y vuelve al soltar sobre la
selección nueva: ajustar no es descartar. Van en su propia capa (`.grip-layer`)
y no con los renglones, que se mezclan en `multiply` con las letras del lienzo:
un tirador es cromo, no rotulador, y multiplicarlo lo apagaría. El blanco de
agarre es de 28 px, bastante mayor que la bolita: el dedo tapa justo lo que va
a coger.

Un PDF sin capa de texto (`hasTextLayer === false`) no tiene nada que
seleccionar, así que ahí el arrastre simple dibuja un rectángulo: la anotación
guarda solo `rects` y el panel la llama «resaltado por área».

`tests/fixtures/escaneado.pdf` es exactamente eso —dos páginas que son solo una
imagen en gris, sin una sola operación de texto—; lo genera
`pnpm fixture:scan`, que escribe el PDF a mano para no añadir una dependencia
que solo sirve para esto.

## Traducción

Al soltar una selección, el popover ofrece traducirla. Es la misma caja con dos
estados —las herramientas de siempre y la tarjeta con el texto— y no un
componente aparte: el colocado, la animación y el descarte ya estaban resueltos
ahí. Una selección a caballo entre dos páginas se traduce entera; son dos
trozos, pero una sola frase.

Ninguna de las dos vías gratuitas cubre el caso sola, así que van las dos detrás
de la misma interfaz y se elige en tiempo de ejecución:

| Proveedor | Dónde | Cuota | Red | Trocea |
|---|---|---|---|---|
| `Translator` del navegador | Chrome 138+ y Edge 148+, solo escritorio | ninguna | ninguna | no |
| MyMemory | en todas partes | 5000 car./día por IP | sí | sí |

La nativa primero: donde existe es gratis, ilimitada, instantánea y no manda el
texto a ninguna parte. El paquete de idioma lo descarga el navegador, no la
página. Solo se cae a MyMemory donde no la hay —el móvil, Firefox, Safari—, y
conviene saber que su memoria de traducción es **pública**: lo que se envía de
forma anónima puede acabar en su corpus compartido.

**El troceo va en bytes.** El tope del parámetro `q` es de 500 bytes, no de
caracteres, y una página con acentos llega antes de lo que parece. Se corta por
la frontera más grande que sirva —frase, cláusula, palabra— y nunca por dentro
de una palabra: media palabra se traduce como basura. Lo natural sería partir
con `(?<=[.!?…])\s+`, pero el *lookbehind* es un error de sintaxis en Safari por
debajo de 16.4 y, siendo un literal, no rompería la traducción sino el bundle
entero al parsearlo; se recorre a mano. Los trozos se piden en serie: una ráfaga
simultánea se come un 429.

**La cuota agotada llega con HTTP 200.** MyMemory mete el aviso en el cuerpo, así
que mirar solo el status daría por buena una traducción que es un mensaje de
error. El tope de selección son 1500 caracteres, y no es una cifra técnica sino
de cortesía: con 5000 al día, tres selecciones largas agotan la jornada. Por
encima, el botón sale deshabilitado en vez de dejar pulsar y fallar después.

**La caché** es una tabla propia (`db.version(2)`) con clave por par de idiomas
y texto. No lleva `BaseRecord` a propósito: es dato derivado, no dato del
usuario. No entra en el export ni en el import, no necesita `deviceId` ni
`deleted`, no tiene nada que sincronizar el día que haya CRDT y se puede borrar
entera sin perder nada escrito. Se poda al escribir, que es el único momento en
que la tabla crece. Con ella, releer un párrafo ya traducido no gasta cuota, no
espera y funciona sin conexión.

El service worker no entra aquí: su `runtimeCaching` solo casa con los assets de
pdf.js. Una caché de respuestas HTTP no sabría que cambiar el idioma destino
invalida todo.

Los dos idiomas se eligen en Ajustes y viven en `localStorage`, como el tema.
Dieciséis en una píldora segmentada no caben, así que ahí va el `<select>` del
sistema, que en móvil sale como rueda nativa. No hay autodetección: se piden dos
idiomas y se ponen dos.

## Sin conexión

La app se instala y abre sin red. El service worker (vite-plugin-pwa, modo
`generateSW`) precachea 34 entradas y unos 2,8 MB: el shell, pdf.js con su
worker, las 14 fuentes base y los perfiles de color. Con eso se abre la
biblioteca y se lee un documento entero estando desconectado, y hay una prueba
que lo hace de verdad —`context.setOffline(true)` y recargar—.

Fuera del precache van los 169 bcmaps (CJK) y los 1,7 MB de wasm (JPEG2000,
JBIG2, QCMS): 169 entradas engordarían el manifiesto y la instalación para algo
que la mayoría de PDFs no pide nunca. Se cachean en runtime con `CacheFirst`,
así que a la segunda ya están.

La actualización se ofrece, no se impone: `registerType: 'prompt'` y un aviso
discreto. Recargar la pestaña por su cuenta a media lectura es grosero.

Los iconos del manifiesto los rasteriza `pnpm icons` desde las mismas formas
del favicon, escribiendo el PNG a mano con `zlib` para no añadir una
dependencia de imagen.

## Exportar e importar

El panel del lector exporta el documento abierto a **Markdown** —para pegar en
tus notas; el color no viaja porque en Obsidian un «— amarillo» colgando de
cada cita es ruido— o a **JSON**. Ajustes exporta toda la biblioteca a un JSON.

El JSON lleva los registros completos menos el blob del PDF: incrustarlos sería
1,37× la biblioteca entera en base64, construida en memoria. Al importar, cada
documento se busca primero por `id` y, si no está, por `fileName` + `byteSize`,
que reconoce el mismo PDF importado en otro dispositivo. Las anotaciones se
funden por `id` y gana la escritura más reciente: para eso lleva `updatedAt` y
`deviceId` desde la fase 1. Lo que no encuentra documento se cuenta y se dice
por su nombre; ni se inventa ni se tira en silencio.

Las descargas van por `blob:`, que no es una petición de red: la promesa de que
nada sale del dispositivo se mantiene.

## pdf.js

El worker y los assets (`cmaps`, `standard_fonts`, `wasm`, `iccs`) se sirven
desde el propio origen. `scripts/sync-pdfjs-assets.mjs` los copia a
`public/pdfjs/` en cada `dev` y `build`; ese directorio está en `.gitignore`.
