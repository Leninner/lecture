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
tests/          Playwright + PDFs de prueba (normal, con índice, protegido, dañado)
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

Atajos: `⌘\` panel lateral · `⌘F` buscar · `⌘±`/`⌘0` zoom · `←`/`→` página.
Del scroll (flechas, espacio, av pág, inicio/fin) se encarga el navegador:
el contenedor se lleva el foco al abrir.

## pdf.js

El worker y los assets (`cmaps`, `standard_fonts`, `wasm`, `iccs`) se sirven
desde el propio origen. `scripts/sync-pdfjs-assets.mjs` los copia a
`public/pdfjs/` en cada `dev` y `build`; ese directorio está en `.gitignore`.
