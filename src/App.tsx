import { lazy, Suspense } from 'react'
import { Spinner } from './components/Spinner'
import { Toolbar } from './components/Toolbar'
import { Library } from './features/library/Library'
import { useRoute } from './store/route'

// El lector arrastra pdf.js (unos 400 kB). Detrás de un import perezoso, la
// biblioteca abre al instante y el visor solo llega al abrir un documento.
const Reader = lazy(() => import('./features/reader/Reader'))

export default function App() {
  const route = useRoute((s) => s.route)

  if (route.name === 'reader') {
    return (
      <Suspense
        fallback={
          <div className="grid h-dvh place-items-center bg-reader text-ink-4">
            <Spinner className="size-5" />
          </div>
        }
      >
        <Reader docId={route.docId} />
      </Suspense>
    )
  }

  return (
    <div className="min-h-dvh bg-canvas text-ink">
      <Toolbar />
      <Library />
    </div>
  )
}
