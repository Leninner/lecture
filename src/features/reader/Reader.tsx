import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AlertIcon, ArrowRightIcon, LockIcon } from '../../components/icons'
import { Spinner } from '../../components/Spinner'
import { COARSE, useMediaQuery, WIDE } from '../../components/useMediaQuery'
import { useAnnotations } from '../../store/annotations'
import { useGestures } from '../../store/gestures'
import { usePalette } from '../../store/palette'
import { useReader } from '../../store/reader'
import { useRoute } from '../../store/route'
import { Annotations } from './Annotations'
import { readerCommands } from './commands'
import { AnnotationsSheet } from './AnnotationsSheet'
import { SignHelp } from '../signs/SignHelp'
import { GestureHud } from './GestureHud'
import { HighlightPopover } from './HighlightPopover'
import { PageList } from './PageList'
import { PointerFx } from './PointerFx'
import { ReaderDock, ReaderMobileBar } from './ReaderMobile'
import { ReaderToolbar } from './ReaderToolbar'
import { Sidebar } from './Sidebar'
import { dropThumbnails } from './thumbCache'
import { useNotes } from './useNotes'
import { useSelectionDraft } from './useSelectionDraft'
import { useCursorStyle } from './useCursorStyle'
import { useShortcuts } from './useShortcuts'
import { useWakeLock } from './useWakeLock'

/** Publica el alto de las dos barras superpuestas, para que la lista de páginas
 *  sepa cuánto papel queda tapado. Se miden en vez de escribirse a mano: el
 *  `translateY` que las esconde no cambia su alto, pero el
 *  `env(safe-area-inset-bottom)` del dock sí, y por dispositivo. */
function useBarInsets(
  top: React.RefObject<HTMLElement | null>,
  bottom: React.RefObject<HTMLElement | null>,
  enabled: boolean,
): void {
  const setInsets = useReader((s) => s.setInsets)

  useLayoutEffect(() => {
    // Sin barras que medir no se publica nada: el valor nominal con el que
    // nace el store ya es el bueno, y pisarlo con ceros movería el papel.
    if (!enabled) return
    const read = () =>
      setInsets(
        top.current?.getBoundingClientRect().height ?? 0,
        bottom.current?.getBoundingClientRect().height ?? 0,
      )
    const observer = new ResizeObserver(read)
    if (top.current) observer.observe(top.current)
    if (bottom.current) observer.observe(bottom.current)
    read()
    return () => observer.disconnect()
  }, [top, bottom, enabled, setInsets])
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-1 items-center justify-center p-6">{children}</div>
}

/** La contraseña no se guarda en ningún sitio: el PDF sigue cifrado en
 *  IndexedDB, así que hay que volver a pedirla en cada apertura. */
function PasswordPanel() {
  const title = useReader((s) => s.doc?.title ?? 'Este documento')
  const retry = useReader((s) => s.passwordRetry)
  const unlock = useReader((s) => s.unlock)
  const [password, setPassword] = useState('')

  return (
    <Centered>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (password) void unlock(password)
        }}
        className="flex w-full max-w-[400px] animate-fade-up flex-col gap-3 rounded-panel bg-surface p-5 shadow-card"
      >
        <span className="grid size-9 place-items-center rounded-btn bg-fill text-ink-2">
          <LockIcon className="size-[18px]" />
        </span>
        <h2 className="text-title font-[650]">Documento protegido</h2>
        <p className="text-body leading-relaxed text-ink-3">
          «{title}» está cifrado. La contraseña no se guarda en el dispositivo, así que hay que
          escribirla cada vez.
        </p>
        <div className="mt-1 flex gap-2.5">
          <input
            type="password"
            value={password}
            autoFocus
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Contraseña"
            aria-label="Contraseña del documento"
            aria-invalid={retry}
            className={`h-11 min-w-0 flex-1 rounded-btn bg-fill px-3 text-label text-ink outline-none placeholder:text-ink-dim ${
              retry ? 'ring-1 ring-danger' : ''
            }`}
          />
          <button
            type="submit"
            disabled={!password}
            className="flex h-11 items-center gap-1.5 rounded-btn bg-accent px-4 text-label font-semibold text-white transition-opacity duration-150 ease-out hover:bg-accent-hover disabled:opacity-40"
          >
            Abrir
            <ArrowRightIcon className="size-4" />
          </button>
        </div>
        {retry ? <p className="text-meta text-danger">La contraseña no es correcta.</p> : null}
      </form>
    </Centered>
  )
}

function FailurePanel({ message }: { message: string }) {
  const go = useRoute((s) => s.go)

  return (
    <Centered>
      <div className="flex w-full max-w-[400px] animate-fade-up flex-col items-start gap-3 rounded-panel bg-surface p-5 shadow-card">
        <span className="grid size-9 place-items-center rounded-btn bg-danger-soft text-danger">
          <AlertIcon className="size-[18px]" />
        </span>
        <h2 className="text-title font-[650]">No se pudo abrir</h2>
        <p className="text-body leading-relaxed text-ink-3">{message}</p>
        <button
          type="button"
          onClick={() => go({ name: 'library' })}
          className="mt-1 h-10 rounded-btn bg-fill px-3.5 text-label font-semibold text-ink transition-colors duration-150 ease-out hover:bg-fill-hover"
        >
          Ir a la biblioteca
        </button>
      </div>
    </Centered>
  )
}

export default function Reader({ docId }: { docId: string }) {
  const status = useReader((s) => s.status)
  const message = useReader((s) => s.message)
  const title = useReader((s) => s.doc?.title ?? '')
  const sidebar = useReader((s) => s.sidebar)
  const toggleSidebar = useReader((s) => s.toggleSidebar)
  const open = useReader((s) => s.open)
  const close = useReader((s) => s.close)
  const chrome = useReader((s) => s.chrome)
  const wide = useMediaQuery(WIDE)
  const coarse = useMediaQuery(COARSE)

  const barRef = useRef<HTMLDivElement>(null)
  const dockRef = useRef<HTMLDivElement>(null)

  const panel = useAnnotations((s) => s.panel)
  const togglePanel = useAnnotations((s) => s.togglePanel)
  const prime = useAnnotations((s) => s.prime)
  const resetNotes = useAnnotations((s) => s.reset)
  const notes = useNotes(docId)

  const ready = status === 'ready'
  const cursor = useCursorStyle(ready && !coarse)

  useShortcuts()
  useSelectionDraft(ready, !coarse)
  useWakeLock(ready)
  useBarInsets(barRef, dockRef, !wide && ready)

  // La paleta vive en el shell y no puede importar este store sin arrastrar
  // pdf.js: los comandos del lector se los entrega el lector mientras está.
  useEffect(() => {
    const { provide } = usePalette.getState()
    provide(readerCommands)
    return () => provide(null)
  }, [])

  useEffect(() => {
    void open(docId)
    return () => {
      // Salir del documento apaga la cámara: al abrir otro no debe volver a
      // encenderse sin que nadie lo pida.
      useGestures.getState().toggle(false)
      close()
      resetNotes()
      dropThumbnails(docId)
    }
  }, [docId, open, close, resetNotes])

  // El panel se abre solo la primera vez que se sabe cuántas anotaciones hay,
  // y solo si ya había alguna: a quien no anota no se le roba ancho de papel.
  useEffect(() => {
    if (notes) prime(notes.length > 0)
  }, [notes, prime])

  useEffect(() => {
    if (!title) return
    const previous = document.title
    document.title = `${title} · Lecture XI`
    return () => {
      document.title = previous
    }
  }, [title])

  // Con el documento abierto en un teléfono, las barras dejan de ser hermanas
  // del papel y pasan a flotar encima. No es decoración: si salieran del flujo
  // al esconderse, el scroller cambiaría de alto, su `ResizeObserver` llamaría
  // a `setSpace` y con «Página» se repintarían todas las páginas visibles a
  // otra escala. Superpuestas, la caja del scroller no se mueve nunca.
  const floating = !wide && ready
  const slide = 'absolute inset-x-0 z-30 transition-transform duration-200 ease-out motion-reduce:transition-none'

  return (
    <div
      data-cursor={cursor.attr}
      style={cursor.style}
      className="relative flex h-dvh flex-col overflow-hidden bg-reader text-ink"
    >
      {wide ? (
        <ReaderToolbar ready={ready} />
      ) : (
        <div
          ref={barRef}
          inert={floating && !chrome}
          className={
            floating ? `${slide} top-0 ${chrome ? '' : '-translate-y-full'}` : 'contents'
          }
        >
          <ReaderMobileBar title={title || 'Documento'} ready={ready} />
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        {wide && ready && sidebar ? (
          <aside className="w-[212px] shrink-0 border-r border-hairline bg-panel">
            <Sidebar />
          </aside>
        ) : null}

        {status === 'loading' ? (
          <Centered>
            <Spinner className="size-5 text-ink-4" />
          </Centered>
        ) : status === 'password' ? (
          <PasswordPanel />
        ) : status === 'ready' ? (
          <PageList />
        ) : (
          <FailurePanel message={message ?? 'No se pudo abrir el documento.'} />
        )}

        {wide && ready && panel ? (
          <aside className="flex w-[312px] shrink-0 flex-col border-l border-hairline bg-panel">
            <Annotations />
            <SignHelp />
          </aside>
        ) : null}
      </div>

      {ready ? <HighlightPopover /> : null}
      {ready && !coarse ? <PointerFx /> : null}
      {ready ? <GestureHud /> : null}

      {floating ? (
        <div
          ref={dockRef}
          inert={!chrome}
          className={`${slide} bottom-0 ${chrome ? '' : 'translate-y-full'}`}
        >
          <ReaderDock />
        </div>
      ) : null}

      {!wide && ready && panel ? (
        <AnnotationsSheet onClose={() => togglePanel(false)} />
      ) : null}

      {!wide && ready && sidebar ? (
        <div className="fixed inset-0 z-40">
          <button
            type="button"
            aria-label="Cerrar el panel lateral"
            onClick={() => toggleSidebar(false)}
            className="absolute inset-0 animate-fade-in bg-black/35"
          />
          <div className="absolute inset-y-0 left-0 w-[264px] animate-slide-in bg-panel shadow-window">
            <Sidebar />
          </div>
        </div>
      ) : null}
    </div>
  )
}
