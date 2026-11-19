import { ArrowLeftIcon, MarkerIcon, PanelIcon } from '../../components/icons'
import { Segmented } from '../../components/Segmented'
import { ThemeControl } from '../../components/ThemeControl'
import { Tooltip } from '../../components/Tooltip'
import { useAnnotations } from '../../store/annotations'
import { type FitMode, useReader } from '../../store/reader'
import { useRoute } from '../../store/route'
import { AreaBadge } from './AreaBadge'
import { GestureButton } from './GestureHud'
import { PageField } from './PageField'
import { SavedBadge } from './SavedBadge'
import { SearchField } from './SearchField'
import { ZoomControl } from './ZoomControl'

const FIT: ReadonlyArray<{ value: FitMode; label: string }> = [
  { value: 'width', label: 'Ancho' },
  { value: 'page', label: 'Página' },
]

const Divider = () => <span className="mx-1 h-[22px] w-px shrink-0 bg-hairline" />

export function ReaderToolbar({ ready }: { ready: boolean }) {
  const go = useRoute((s) => s.go)
  const sidebar = useReader((s) => s.sidebar)
  const toggleSidebar = useReader((s) => s.toggleSidebar)
  const fit = useReader((s) => s.fit)
  const setFit = useReader((s) => s.setFit)
  const panel = useAnnotations((s) => s.panel)
  const togglePanel = useAnnotations((s) => s.togglePanel)

  return (
    <header className="z-30 flex h-[52px] shrink-0 items-center gap-2.5 border-b border-hairline bg-toolbar px-4 backdrop-blur-[20px]">
      <Tooltip label="Biblioteca">
        <button
          type="button"
          aria-label="Volver a la biblioteca"
          onClick={() => go({ name: 'library' })}
          className="grid size-[30px] place-items-center rounded-btn bg-fill text-ink-2 transition-colors duration-150 ease-out hover:bg-fill-hover hover:text-ink"
        >
          <ArrowLeftIcon className="size-[17px]" />
        </button>
      </Tooltip>

      {ready ? (
        <>
          <Tooltip label="Panel lateral" keys="⌘\">
            <button
              type="button"
              aria-label="Panel lateral"
              aria-pressed={sidebar}
              onClick={() => toggleSidebar()}
              className={`grid size-[30px] place-items-center rounded-btn transition-colors duration-150 ease-out ${
                sidebar ? 'bg-accent-soft text-accent-ink' : 'bg-fill text-ink-2 hover:bg-fill-hover'
              }`}
            >
              <PanelIcon className="size-[17px]" />
            </button>
          </Tooltip>

          <Divider />
          <ZoomControl />
          <Segmented value={fit} onChange={setFit} options={FIT} label="Ajuste de página" />
          {/* Los controles secundarios se van cayendo según encoge la ventana:
              antes que apretujarlos, desaparecen. */}
          <span className="hidden lg:contents">
            <Divider />
            <PageField />
          </span>

          <div className="flex-1" />

          <AreaBadge className="hidden lg:flex" />
          <div className="hidden md:block">
            <SearchField />
          </div>
          <Tooltip label="Anotaciones" keys="⌘J">
            <button
              type="button"
              aria-label="Anotaciones"
              aria-pressed={panel}
              onClick={() => togglePanel()}
              className={`grid size-[30px] place-items-center rounded-btn transition-colors duration-150 ease-out ${
                panel ? 'bg-accent-soft text-accent-ink' : 'bg-fill text-ink-2 hover:bg-fill-hover'
              }`}
            >
              <MarkerIcon className="size-[17px]" />
            </button>
          </Tooltip>
          <GestureButton />
          <ThemeControl />
          <div className="hidden xl:block">
            <SavedBadge />
          </div>
        </>
      ) : (
        <>
          <div className="flex-1" />
          <ThemeControl />
        </>
      )}
    </header>
  )
}
