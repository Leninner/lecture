import {
  ArrowLeftIcon,
  HandIcon,
  MarkerIcon,
  PanelIcon,
  SearchIcon,
  SettingsIcon,
} from '../../components/icons'
import { ThemeControl } from '../../components/ThemeControl'
import { useAnnotations } from '../../store/annotations'
import { useGestures } from '../../store/gestures'
import { useReader } from '../../store/reader'
import { useRoute } from '../../store/route'
import { SavedBadge } from './SavedBadge'
import { SearchField } from './SearchField'
import { ZoomControl } from './ZoomControl'

/** Barra superior de móvil: atrás, título y lo justo. Al buscar, el campo
 *  ocupa la barra entera en vez de apretarse en un hueco de 40 px. */
export function ReaderMobileBar({ title, ready }: { title: string; ready: boolean }) {
  const go = useRoute((s) => s.go)
  const searchOpen = useReader((s) => s.search.open)
  const openSearch = useReader((s) => s.openSearch)

  if (ready && searchOpen) {
    return (
      <header className="z-30 flex h-[46px] shrink-0 items-center border-b border-hairline bg-toolbar px-2.5 backdrop-blur-[20px]">
        <SearchField full />
      </header>
    )
  }

  return (
    <header className="z-30 flex h-[46px] shrink-0 items-center gap-1 border-b border-hairline bg-toolbar pr-1.5 pl-0.5 backdrop-blur-[20px]">
      <button
        type="button"
        aria-label="Volver a la biblioteca"
        onClick={() => go({ name: 'library' })}
        className="grid size-11 shrink-0 place-items-center rounded-btn text-accent-ink"
      >
        <ArrowLeftIcon className="size-[18px]" />
      </button>
      <span className="min-w-0 flex-1 truncate text-label font-semibold tracking-[-0.01em]">
        {title}
      </span>
      {ready ? (
        <button
          type="button"
          aria-label="Buscar en el documento"
          onClick={() => openSearch(true)}
          className="grid size-11 shrink-0 place-items-center rounded-btn text-ink-2"
        >
          <SearchIcon className="size-[18px]" />
        </button>
      ) : null}
      <ThemeControl large />
    </header>
  )
}

/** Barra inferior: lo que se usa con el pulgar mientras se lee. */
export function ReaderDock() {
  const sidebar = useReader((s) => s.sidebar)
  const toggleSidebar = useReader((s) => s.toggleSidebar)
  const panel = useAnnotations((s) => s.panel)
  const togglePanel = useAnnotations((s) => s.togglePanel)
  const go = useRoute((s) => s.go)
  const gestures = useGestures((s) => s.active)
  const toggleGestures = useGestures((s) => s.toggle)

  return (
    <nav className="z-30 flex min-h-16 shrink-0 items-center justify-between gap-2 border-t border-hairline bg-toolbar px-3 pb-[env(safe-area-inset-bottom)] backdrop-blur-[20px]">
      <button
        type="button"
        aria-label="Panel lateral"
        aria-pressed={sidebar}
        onClick={() => toggleSidebar()}
        className={`grid size-11 place-items-center rounded-btn transition-colors duration-150 ease-out ${
          sidebar ? 'bg-accent-soft text-accent-ink' : 'text-ink-2'
        }`}
      >
        <PanelIcon className="size-[18px]" />
      </button>
      <ZoomControl />
      <button
        type="button"
        aria-label="Anotaciones"
        aria-pressed={panel}
        onClick={() => togglePanel()}
        className={`grid size-11 place-items-center rounded-btn transition-colors duration-150 ease-out ${
          panel ? 'bg-accent-soft text-accent-ink' : 'text-ink-2'
        }`}
      >
        <MarkerIcon className="size-[18px]" />
      </button>
      <button
        type="button"
        aria-label="Leer con señas"
        aria-pressed={gestures}
        onClick={() => toggleGestures()}
        className={`grid size-11 place-items-center rounded-btn transition-colors duration-150 ease-out ${
          gestures ? 'bg-accent-soft text-accent-ink' : 'text-ink-2'
        }`}
      >
        <HandIcon className="size-[18px]" />
      </button>
      <button
        type="button"
        aria-label="Ajustes"
        onClick={() => go({ name: 'settings' })}
        className="grid size-11 place-items-center rounded-btn text-ink-2"
      >
        <SettingsIcon className="size-[18px]" />
      </button>
      <SavedBadge compact />
    </nav>
  )
}
