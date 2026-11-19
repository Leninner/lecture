import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

const { version } = JSON.parse(readFileSync('./package.json', 'utf8')) as { version: string }

const ICON = (src: string, sizes: string, purpose?: 'maskable') => ({
  src,
  sizes,
  type: 'image/png',
  ...(purpose ? { purpose } : {}),
})

export default defineConfig({
  // Rutas relativas en el HTML: `dist/` se puede servir tal cual desde la raíz
  // o desde cualquier subdirectorio sin volver a compilar. Es la otra mitad de
  // la promesa del hash — esa quita las reescrituras de servidor, esta quita el
  // `/assets/…` absoluto que daba 404 en `/lecture-xi/`.
  base: './',
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // `prompt` y no `autoUpdate`: recargar la pestaña sola a media lectura es
      // grosero. Cuando hay versión nueva se ofrece, no se impone.
      registerType: 'prompt',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Lecture XI',
        short_name: 'Lecture XI',
        description: 'Lee y anota PDFs en el navegador. Sin cuenta, sin instalar.',
        lang: 'es',
        // Relativos: la app se sirve igual desde la raíz que desde un
        // subdirectorio, que es también por lo que las rutas van en el hash.
        start_url: '.',
        scope: '.',
        display: 'standalone',
        background_color: '#FAFAFA',
        theme_color: '#1E9E5A',
        icons: [
          ICON('pwa-192.png', '192x192'),
          ICON('pwa-512.png', '512x512'),
          ICON('pwa-512-maskable.png', '512x512', 'maskable'),
        ],
      },
      workbox: {
        // Precache: el shell, pdf.js con su worker, las 14 fuentes base y los
        // perfiles de color. Con esto se abre y se lee sin conexión.
        globPatterns: [
          '**/*.{js,mjs,css,html,svg,png,webmanifest}',
          'pdfjs/standard_fonts/**/*.{pfb,ttf}',
          'pdfjs/iccs/**/*.icc',
          // Las ilustraciones del alfabeto LSEC: 20 KB, y sin ellas la
          // bienvenida de las señas no enseña nada.
          'signs/*.webp',
        ],
        // Fuera del precache: 169 bcmaps (CJK) y 1,7 MB de wasm (JPEG2000,
        // JBIG2, QCMS). Meterlos engordaría el manifiesto y la instalación
        // para algo que la mayoría de PDFs no pide nunca; van a runtime.
        // Y los gestos: 14 MB de wasm y 8 MB de modelo que solo baja quien los
        // enciende. La primera vez van a la caché de runtime y desde ahí
        // funcionan sin conexión.
        globIgnores: ['pdfjs/cmaps/**', 'pdfjs/wasm/**', 'mediapipe/**'],
        // El worker de pdf.js son 1,2 MB y el límite por defecto es 2 MiB.
        maximumFileSizeToCacheInBytes: 3_000_000,
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            urlPattern: ({ url }: { url: URL }) => /\/mediapipe\//.test(url.pathname),
            handler: 'CacheFirst',
            options: {
              cacheName: 'lecture-xi-mediapipe',
              expiration: { maxEntries: 8 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            urlPattern: ({ url }: { url: URL }) => /\/pdfjs\/(cmaps|wasm)\//.test(url.pathname),
            handler: 'CacheFirst',
            options: {
              cacheName: 'lecture-xi-pdfjs',
              // 169 bcmaps + 13 de wasm, con sitio de sobra.
              expiration: { maxEntries: 220 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
  // El pie de Ajustes dice la versión: que salga de package.json y no de una
  // cadena escrita a mano que se quedará vieja.
  define: { __APP_VERSION__: JSON.stringify(version) },
  worker: { format: 'es' },
})
