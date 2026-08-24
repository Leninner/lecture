import { defineConfig } from 'vitest/config'

// Vitest y no `node --test`: los módulos de `src/lib` están escritos para el
// resolvedor de Vite —imports relativos sin extensión, `import.meta.env`— y con
// Node habría que montarles un loader aparte. Compartir el pipeline del build
// significa que lo que prueba la unitaria es el mismo módulo que se empaqueta.
//
// Config propia y no la clave `test` de vite.config.ts: aquí no hacen falta
// Tailwind ni el plugin de PWA, y arrancarlos por cada `vitest run` es tiempo
// regalado.
export default defineConfig({
  test: {
    // `tests/*.spec.ts` son de Playwright: necesitan navegador y el build de
    // producción, así que aquí solo entra `tests/unit`.
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
    setupFiles: ['tests/unit/setup.ts'],
  },
})
