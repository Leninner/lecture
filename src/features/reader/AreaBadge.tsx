import { MarkerIcon } from '../../components/icons'
import { useReader } from '../../store/reader'

/** Aviso de que este PDF es un escaneo: no hay texto que seleccionar, así que
 *  el arrastre sobre la página dibuja un rectángulo. Va discreto porque
 *  explica una diferencia de gesto, no un error. */
export function AreaBadge({ className = '' }: { className?: string }) {
  const area = useReader((s) => s.doc?.hasTextLayer === false)
  if (!area) return null

  return (
    <span
      className={`flex h-[26px] items-center gap-1.5 rounded-full bg-fill px-2.5 text-eyebrow whitespace-nowrap text-ink-3 ${className}`}
    >
      <MarkerIcon className="size-3.5 shrink-0" />
      PDF sin texto — resaltado por área
    </span>
  )
}
