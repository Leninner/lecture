import { SettingsIcon } from './icons'
import { ThemeControl } from './ThemeControl'
import { Tooltip } from './Tooltip'
import { useRoute } from '../store/route'

export function Toolbar() {
  const go = useRoute((s) => s.go)

  return (
    <header className="sticky top-0 z-30 flex h-[52px] items-center gap-3 border-b border-hairline bg-toolbar px-4 backdrop-blur-[20px] sm:px-[18px]">
      <span className="text-label font-semibold tracking-[-0.01em]">Lecture XI</span>
      <div className="flex-1" />
      <span
        className="hidden items-center gap-[7px] text-meta text-ink-3 sm:flex"
        title="Los documentos y las notas no salen de este navegador"
      >
        <span className="size-1.5 rounded-full bg-accent" />
        Todo local
      </span>
      <Tooltip label="Ajustes">
        <button
          type="button"
          aria-label="Ajustes"
          onClick={() => go({ name: 'settings' })}
          className="grid size-[30px] place-items-center rounded-btn bg-fill text-ink-2 transition-colors duration-150 ease-out hover:bg-fill-hover hover:text-ink"
        >
          <SettingsIcon className="size-[17px]" />
        </button>
      </Tooltip>
      <ThemeControl />
    </header>
  )
}
