# Marca

Lee y anota PDFs en el navegador. Sin cuenta, sin instalar, sin servidor.

Todo —documentos y anotaciones— vive en IndexedDB en el propio dispositivo.
En runtime la app no hace **ninguna** petición fuera de su origen; hay un test
que lo comprueba.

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
src/features/   pantallas: biblioteca y lector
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

Atajos: `⌘\` panel lateral · `⌘J` anotaciones · `⌘F` buscar · `⌘±`/`⌘0` zoom ·
`←`/`→` página · `1`–`5` color. Del scroll (flechas, espacio, av pág,
inicio/fin) se encarga el navegador: el contenedor se lleva el foco al abrir.

`1`–`5` solo hacen algo cuando hay a qué aplicarlo —con el popover abierto o
sobre la anotación elegida—; nunca cambian un ajuste invisible. `⌘K` sigue
libre a propósito.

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

Un PDF sin capa de texto (`hasTextLayer === false`) no tiene nada que
seleccionar, así que ahí el arrastre simple dibuja un rectángulo: la anotación
guarda solo `rects` y el panel la llama «resaltado por área».

`tests/fixtures/escaneado.pdf` es exactamente eso —dos páginas que son solo una
imagen en gris, sin una sola operación de texto—; lo genera
`pnpm fixture:scan`, que escribe el PDF a mano para no añadir una dependencia
que solo sirve para esto.

## pdf.js

El worker y los assets (`cmaps`, `standard_fonts`, `wasm`, `iccs`) se sirven
desde el propio origen. `scripts/sync-pdfjs-assets.mjs` los copia a
`public/pdfjs/` en cada `dev` y `build`; ese directorio está en `.gitignore`.
