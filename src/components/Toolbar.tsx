import { ThemeControl } from './ThemeControl'

export function Toolbar() {
  return (
    <header className="sticky top-0 z-30 flex h-[52px] items-center gap-3 border-b border-hairline bg-toolbar px-4 backdrop-blur-[20px] sm:px-[18px]">
      <span className="text-label font-semibold tracking-[-0.01em]">Marca</span>
      <div className="flex-1" />
      <span
        className="hidden items-center gap-[7px] text-meta text-ink-3 sm:flex"
        title="Los documentos y las notas no salen de este navegador"
      >
        <span className="size-1.5 rounded-full bg-accent" />
        Todo local
      </span>
      <ThemeControl />
    </header>
  )
}
