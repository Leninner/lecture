import { Segmented } from '../../components/Segmented'
import { useReader, type SidebarTab } from '../../store/reader'
import { Outline } from './Outline'
import { Thumbnails } from './Thumbnails'

const TABS: ReadonlyArray<{ value: SidebarTab; label: string }> = [
  { value: 'pages', label: 'Páginas' },
  { value: 'outline', label: 'Índice' },
]

/** Columna de 212 px del design: segmentado arriba y miniaturas o índice
 *  debajo. En móvil la usa el cajón deslizante con el mismo contenido. */
export function Sidebar() {
  const tab = useReader((s) => s.tab)
  const setTab = useReader((s) => s.setTab)

  return (
    <div className="flex h-full min-h-0 w-full flex-col gap-3.5 px-3 py-3.5">
      <Segmented value={tab} onChange={setTab} options={TABS} fill label="Panel lateral" />
      {tab === 'pages' ? <Thumbnails /> : <Outline />}
    </div>
  )
}
