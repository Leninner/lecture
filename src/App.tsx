import { lazy, Suspense } from 'react'
import { CommandPalette } from './components/CommandPalette'
import { PwaPrompts } from './components/PwaPrompts'
import { Spinner } from './components/Spinner'
import { Toolbar } from './components/Toolbar'
import { useMediaQuery } from './components/useMediaQuery'
import { Library } from './features/library/Library'
import { Settings } from './features/settings/Settings'
import { useGestures } from './store/gestures'
import { useRoute } from './store/route'

// El lector arrastra pdf.js (unos 400 kB). Detrás de un import perezoso, la
// biblioteca abre al instante y el visor solo llega al abrir un documento.
const Reader = lazy(() => import('./features/reader/Reader'))
// La bienvenida de las señas solo baja si alguien la abre.
const SignOnboarding = lazy(() => import('./features/signs/SignOnboarding'))

function Onboarding() {
  const open = useGestures((s) => s.onboarding)
  if (!open) return null
  return (
    <Suspense fallback={null}>
      <SignOnboarding />
    </Suspense>
  )
}

/** El mismo corte que usa la biblioteca para decidir barra lateral o píldoras.
 *  Con barra lateral no hace falta la barra superior: la marca, la búsqueda y
 *  los ajustes ya viven en la columna. */
const SHELF = '(min-width: 1024px)'

export default function App() {
  const route = useRoute((s) => s.route)
  const shelf = useMediaQuery(SHELF)

  if (route.name === 'reader') {
    return (
      <>
        <Suspense
          fallback={
            <div className="grid h-dvh place-items-center bg-reader text-ink-4">
              <Spinner className="size-5" />
            </div>
          }
        >
          <Reader docId={route.docId} />
        </Suspense>
        {/* En el lector de móvil hay barra inferior: la tarjeta se sube. */}
        <PwaPrompts raised />
        <CommandPalette />
        <Onboarding />
      </>
    )
  }

  if (route.name === 'settings') {
    return (
      <>
        <Settings />
        <PwaPrompts />
        <CommandPalette />
        <Onboarding />
      </>
    )
  }

  return (
    <div className={shelf ? 'bg-canvas text-ink' : 'min-h-dvh bg-canvas text-ink'}>
      {shelf ? null : <Toolbar />}
      <Library />
      <PwaPrompts />
      <CommandPalette />
    </div>
  )
}
