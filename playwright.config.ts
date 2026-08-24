import { defineConfig, devices } from '@playwright/test'

const PORT = 4173
const baseURL = `http://localhost:${PORT}`

/** Las capturas del design no afirman nada: escriben `.shots/` para mirarlas.
 *  Corren en un solo navegador —tres se pisarían los archivos— y en CI se
 *  saltan enteras (lo hace el propio `shots.spec.ts`). */
const SHOTS = /shots\.spec\.ts/

// Se prueba contra el build de producción, no contra el dev server: es donde
// se ve si el worker de pdf.js y sus assets resuelven bien desde el propio origen.
export default defineConfig({
  testDir: './tests',
  // Solo `.spec.ts`: `tests/unit/*.test.ts` son de vitest y aquí ni arrancan.
  testMatch: '**/*.spec.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? 'github' : [['list']],
  use: { baseURL, trace: 'on-first-retry' },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] }, testIgnore: SHOTS },
    { name: 'webkit', use: { ...devices['Desktop Safari'] }, testIgnore: SHOTS },
  ],
  webServer: {
    command: `pnpm build && pnpm exec vite preview --port ${PORT} --strictPort`,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
})
