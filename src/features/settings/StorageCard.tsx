import { formatBytes } from '../../lib/format'
import { STORAGE_WARN_RATIO, type StorageStatus } from '../../lib/storage'

interface StorageCardProps {
  status: StorageStatus | null
  documents: number
  annotations: number
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

export function StorageCard({ status, documents, annotations }: StorageCardProps) {
  const line = `${plural(documents, 'documento', 'documentos')} · ${
    annotations === 0 ? 'sin anotaciones' : plural(annotations, 'anotación', 'anotaciones')
  } · todo en este dispositivo`

  return (
    <div className="flex flex-col gap-3 rounded-panel bg-sunken p-4">
      {status ? (
        <>
          <p className="flex items-baseline gap-[7px]">
            <span className="tnum text-display font-strong">{formatBytes(status.usage)}</span>
            <span className="text-meta text-ink-3">de {formatBytes(status.quota)} disponibles</span>
          </p>
          <span className="block h-1.5 overflow-hidden rounded-full bg-track">
            <span
              className={`block h-full rounded-full ${
                status.ratio >= STORAGE_WARN_RATIO ? 'bg-danger' : 'bg-accent'
              }`}
              // Un uso ínfimo tiene que verse igual: la barra nunca baja de 2 px.
              style={{ width: `max(2px, ${Math.min(100, status.ratio * 100).toFixed(1)}%)` }}
            />
          </span>
        </>
      ) : (
        <p className="text-meta text-ink-3">
          Este navegador no dice cuánto espacio queda.
        </p>
      )}
      <p className="text-meta text-ink-3">{line}</p>
    </div>
  )
}
