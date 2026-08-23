import { useReader } from '../../store/reader'

/** El punto verde del design: nada sale de aquí, y parpadea mientras se
 *  escribe. El texto no cambia a propósito: si cambiara, la toolbar entera
 *  daría un salto cada vez que se pasa de página. */
export function SavedBadge({ compact = false }: { compact?: boolean }) {
  const saving = useReader((s) => s.saving)

  return (
    <span
      title={saving ? 'Guardando en este dispositivo…' : 'Guardado en este dispositivo'}
      className={`flex items-center gap-[7px] rounded-btn bg-accent-soft px-2.5 text-meta font-[550] whitespace-nowrap text-accent-ink ${
        compact ? 'h-8 rounded-full' : 'h-[30px]'
      }`}
    >
      <span className={`size-1.5 rounded-full bg-accent ${saving ? 'animate-pulse' : ''}`} />
      {compact ? 'Guardado' : 'Guardado localmente'}
    </span>
  )
}
