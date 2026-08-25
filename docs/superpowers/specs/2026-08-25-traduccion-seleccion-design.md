# Traducir la selección

Leyendo en otro idioma, lo que interrumpe es no entender la frase. Seleccionar
un trozo de página y ver su traducción, sin salir del lector y sin cuenta en
ningún sitio.

Solo traductor. No hay diccionario, ni acepciones, ni fonética: eso es otro
problema y no es el que se está resolviendo aquí.

## El precio

El README promete hoy que «en runtime la app no hace **ninguna** petición fuera
de su origen», y `tests/annotations.spec.ts:370` lo verifica. Traducir por red
rompe esa frase. Se rompe a sabiendas, y el spec se hace cargo de las tres
consecuencias:

1. El README pierde la frase absoluta y gana un párrafo que dice **qué** sale,
   **cuándo** y **adónde**. Nada sale sin que el lector pulse traducir.
2. El test de anotaciones se queda **intacto**. Anotar sigue sin generar una
   sola petición fuera. Se añade uno nuevo que comprueba que traducir toca el
   host configurado y ninguno más.
3. MyMemory es una memoria de traducción **pública**: lo que se envía de forma
   anónima puede acabar en su corpus compartido. Con un libro publicado da
   igual; conviene que esté escrito. Quien lea PDFs privados en Chrome de
   escritorio nunca llega a MyMemory, porque el proveedor nativo va primero.

## Dónde vive cada cosa

```
src/lib/translate/index.ts       translate(): caché + proveedor, y lo que reexporta
src/lib/translate/provider.ts    la interfaz, TranslationError, MAX_CHARS, pickProvider
src/lib/translate/languages.ts   la lista curada de idiomas (ISO 639-1)
src/lib/translate/native.ts      adaptador de la API del navegador
src/lib/translate/mymemory.ts    adaptador HTTP, con chunk() dentro
src/lib/translate/cache.ts       lectura, escritura y poda de la tabla
src/lib/db.ts                    +tabla `translations`, db.version(2)
src/store/translation.ts         preferencias (from, to) en localStorage
src/features/reader/useTranslation.ts   orquesta caché, proveedor y aborto
src/features/reader/HighlightPopover.tsx  +segundo estado
src/features/settings/Settings.tsx        +tarjeta «Traducción»
```

**El orden importa.** `translate()` mira la caché **antes** de elegir proveedor:
un acierto no debe preguntarle a nadie si está disponible ni tocar la red. Solo
si falla se resuelve el proveedor, se traduce y se escribe la fila. El hook se
queda con el estado de la vista y el aborto, sin lógica de negocio.

No se consulta `navigator.onLine`: miente en cuanto hay un portal cautivo, y un
`fetch` que no sale ya se traduce a `offline` en el adaptador. Un camino en vez
de dos.

## Dos proveedores tras una interfaz

Ninguna de las dos opciones gratuitas cubre el caso entera:

| Proveedor | Dónde | Cuota | Red | Trocea |
|---|---|---|---|---|
| `Translator` nativa | Chrome 138+ / Edge 148+, **solo escritorio** | ninguna | ninguna (on-device) | no |
| MyMemory | en todas partes | 5000 car./día por IP | sí | sí, 500 B/petición |

Así que van las dos, detrás de la misma interfaz, y se elige en tiempo de
ejecución. La nativa primero: donde existe es gratis, ilimitada, instantánea y
no manda el texto a ninguna parte.

```ts
// src/lib/translate/provider.ts
export type ProviderId = 'native' | 'mymemory'

export type FailureKind =
  | 'offline'      // no hay red y no estaba en caché
  | 'quota'        // se acabó lo de hoy
  | 'too-long'     // la selección pasa del tope
  | 'unsupported'  // ese par de idiomas no
  | 'failed'       // cualquier otra cosa

export class TranslationError extends Error {
  constructor(readonly kind: FailureKind) { super(kind) }
}

export interface TranslationProvider {
  id: ProviderId
  /** ¿Puede este proveedor con este par, aquí y ahora? */
  available(from: LangCode, to: LangCode): Promise<boolean>
  translate(text: string, from: LangCode, to: LangCode, signal: AbortSignal): Promise<string>
}
```

`pickProvider(from, to)` pregunta al nativo y, si dice que no, devuelve
MyMemory. El resultado se memoriza por par mientras dure la sesión: preguntar
es asíncrono y se hace en cada selección.

El troceo vive **dentro** del adaptador de MyMemory, no en la interfaz. El
nativo no tiene ese problema y no debe pagar por él.

### El adaptador nativo

```ts
if (!('Translator' in self)) return false
const state = await Translator.availability({ sourceLanguage: from, targetLanguage: to })
return state !== 'unavailable'
```

`'downloadable'` y `'downloading'` cuentan como disponible: el paquete de
idioma lo baja el navegador la primera vez y el estado de carga de la tarjeta
ya cubre esa espera. La instancia de `Translator` se guarda en un `Map` por
par y se reutiliza durante la sesión; crearla en cada selección es caro.

La descarga del paquete la hace el navegador, no la página. No aparece como
petición de la app y no cuenta contra la promesa del README.

### El adaptador de MyMemory

`GET https://api.mymemory.translated.net/get?q=<texto>&langpair=<from>|<to>`

Sin clave, sin registro, con CORS. La cuota se cuenta por IP del cliente, y
como aquí no hay servidor propio cada lector gasta la suya.

**El troceo va en bytes, no en caracteres.** El tope de 500 es de bytes, y una
página en español con acentos —o cualquier cosa en CJK— llega antes de lo que
parece. Se mide con `TextEncoder`.

`chunk(text)` corta por frontera de frase acumulando frases mientras quepan. El
corte **no** usa `/(?<=[.!?…])\s+/`: el *lookbehind* es un error de sintaxis en
Safari por debajo de 16.4 y, siendo un literal, rompería el bundle entero al
parsearlo, no solo la traducción. Se recorre a mano. Una frase que sola pase de 500 B se parte por comas y,
si aún no cabe, por palabras. **Nunca se parte una palabra.** Los trozos se
recomponen con un espacio: la selección ya llega con los bordes limpios de
`sliceForPage`, así que no hay blancos significativos que preservar.

Los trozos se piden **en serie**, no en paralelo: una ráfaga simultánea se come
un 429.

**La cuota agotada llega con HTTP 200.** MyMemory responde 200 y mete el aviso
en el cuerpo (`quotaFinished: true`, o un `responseDetails` que empieza por
`MYMEMORY WARNING`, o ese mismo texto colado en `translatedText`). Mirar solo
el status daría por buena una traducción que es un mensaje de error. Se
inspecciona el cuerpo y se lanza `TranslationError('quota')`.

### El tope de selección

`MAX_CHARS = 1500`. Por encima, `too-long`.

No es una cifra técnica, es una de cortesía: con 5000 caracteres al día, tres
selecciones largas agotan la jornada. El botón de traducir sale apagado, en vez
de dejar pulsar y fallar después.

Apagado con `aria-disabled` y **no** con `disabled`: a un botón deshabilitado
Chrome no le manda eventos de ratón, así que el tooltip que explica el porqué no
saldría nunca. Pulsarlo abre la tarjeta con el motivo y no pide nada, porque
`translate()` corta por el tope antes de mirar la caché o la red.

## La caché

Tabla nueva, `db.version(2)`:

```ts
export interface TranslationRow {
  /** `${from}|${to}|${hash(text)}` */
  key: string
  /** El original. Se compara entero: así una colisión de hash es inofensiva. */
  text: string
  result: string
  at: number
}
```

```
translations: 'key, at'
```

**No lleva `BaseRecord`.** Es dato derivado, no dato del usuario: no necesita
`deviceId`, ni `deleted`, ni `updatedAt`, no entra en el export ni en el import
de `lib/backup.ts`, y no tiene nada que sincronizar el día que haya CRDT. Se
puede borrar entera sin que se pierda nada que el lector haya escrito.

El hash es un FNV-1a de 32 bits sobre la cadena, escrito a mano: no merece una
dependencia y da igual que colisione porque `text` se compara entero de todos
modos.

Poda al escribir: si la tabla pasa de 2000 filas, se borran las 200 más viejas
por `at`. Sin cron, sin timers, sin estado: el único momento en que la tabla
crece es el único momento en que hace falta mirarla.

`wipeEverything()` la vacía también. Quien pulsa «Borrar datos» quiere recuperar
el espacio, y estas filas lo ocupan igual que los documentos; no hay nada escrito
por el usuario que se pueda perder ahí.

Con esto, releer un párrafo ya traducido no gasta cuota, no espera y funciona
sin conexión.

**El service worker no entra aquí.** El `runtimeCaching` de `vite.config.ts`
solo casa con `/pdfjs/(cmaps|wasm)/`, así que la petición a MyMemory no la
intercepta nadie. Es a propósito: la caché de traducciones es la tabla, con su
clave por par de idiomas y su poda, no un almacén de respuestas HTTP que no
sabe que cambiar el idioma destino invalida todo.

## Las preferencias

Calco del patrón de `store/layout.ts`: `localStorage` bajo
`lecture-xi.translate`, valores validados al leer, fallo silencioso si el
almacenamiento está bloqueado.

```ts
// src/store/translation.ts
interface TranslatePrefs { from: LangCode; to: LangCode }
```

Por defecto `en` → `es`.

La lista de idiomas es corta y curada (`src/lib/translate/languages.ts`),
códigos ISO 639-1, la intersección de lo que las dos vías hacen bien. Ampliarla
es añadir una línea.

En Ajustes, una tarjeta «Traducción» con dos selectores. Nada más: ni proveedor
elegible, ni clave de API, ni autodetección.

## La UI

El popover ya sale al soltar la selección y ya sabe colocarse, animarse y
descartarse. Gana un segundo estado en vez de un componente nuevo:

- **`tools`** — lo de hoy: cinco colores, nota, copiar, y un botón de traducir.
- **`translation`** — la misma caja con el par de idiomas, el texto traducido,
  un botón de volver y uno de copiar.

El botón de traducir solo aparece con `draft.kind === 'text'`; un resaltado por
área no tiene texto que traducir, igual que hoy no tiene botón de copiar. El
texto que se envía es `draft.slices.map(s => s.quote).join(' ')`: una selección
a caballo entre dos páginas se traduce entera, no la primera mitad.

El estado de la vista es local al popover. Se desmonta al cerrarse el draft, así
que no hay nada que resetear ni que meter en el store. La petición, la caché y
el aborto viven en un hook, `src/features/reader/useTranslation.ts`; cambiar de
selección aborta la anterior con su `AbortController`.

**Tres detalles que hay que acertar:**

`useLayoutEffect` del popover depende hoy de `[box]`. La tarjeta de traducción
mide otra cosa que la barra de herramientas, así que la vista entra en las
dependencias: si no, la tarjeta se pinta descolocada o se sale de la ventana.

Con la tarjeta abierta, los atajos `1`–`5` del lector se callan, como ya se
callan con la paleta delante. Estando leyendo una traducción, un `3` no debe
subrayar nada.

La región del resultado va con `aria-live="polite"`. La traducción llega
después de pulsar y nadie va a mirar dos veces a ver si ya está.

Tamaño: hasta 320 px de ancho, hasta 40 vh de alto con scroll interno. En móvil,
`min(320px, 100vw - 16px)`.

## Qué se ve cuando falla

| Situación | Qué se ve |
|---|---|
| Selección > 1500 caracteres | El botón sale deshabilitado, con tooltip |
| Sin conexión y no está en caché | «Sin conexión. La traducción necesita red.» |
| Cuota agotada | «Se acabó la cuota de traducción de hoy.» |
| Par no disponible | «Ese par de idiomas no está disponible.» |
| Cualquier otro fallo | «No se pudo traducir.», con reintentar |

Sin conexión pero **con** caché no es un fallo: sale la traducción, sin más.

## Pruebas

**Unitarias** (`tests/unit/`):

- `chunk()`: ningún trozo pasa de 500 bytes; no parte palabras; recompone el
  texto; cuenta bytes y no caracteres con acentos y con CJK.
- Clave de caché: misma entrada → misma clave; cambiar `from` o `to` cambia la
  clave; una colisión forzada de hash no devuelve la traducción equivocada.
- Poda: pasando de 2000 filas se van las más viejas y no las últimas.
- `pickProvider`: con un `Translator` falso en `globalThis` elige el nativo; sin
  él, MyMemory; con `availability` devolviendo `'unavailable'`, MyMemory.
- Cuota: un cuerpo de MyMemory con el aviso y HTTP 200 lanza `'quota'`, no
  devuelve el aviso como traducción.

**E2E** (Playwright). MyMemory va **siempre** por `page.route()`: la suite no
toca la red real ni gasta cuota de nadie.

- Seleccionar, traducir, ver el texto traducido en el popover.
- Repetir la misma selección no genera una segunda petición.
- `context.setOffline(true)` sin caché: sale el aviso de sin conexión. Con
  caché: sale la traducción.
- Traducir no toca ningún host que no sea el configurado.
- `annotations.spec.ts:370` sigue pasando sin tocarlo: anotar no sale del
  origen.

## Fuera de alcance

- Autodetección del idioma de origen. Se piden dos idiomas y se ponen dos.
- Guardar la traducción en la anotación, verla en el panel o exportarla.
- Traducir la página o el documento entero.
- LibreTranslate autohospedado, DeepL, o cualquier proveedor con clave.
- Botón de vaciar la caché en Ajustes.
- Barra de progreso de la descarga del paquete de idioma.
