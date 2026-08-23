import { AlertIcon } from '../../components/icons'
import { formatBytes, formatPercent } from '../../lib/format'
import { STORAGE_WARN_RATIO, type StorageStatus } from '../../lib/storage'

export function StorageNotice({ status }: { status: StorageStatus | null }) {
  if (!status || status.ratio < STORAGE_WARN_RATIO) return null

  return (
    <div className="mt-6 flex items-start gap-3 rounded-panel bg-danger-soft p-3.5">
      <AlertIcon className="mt-px size-[18px] shrink-0 text-danger" />
      <p className="text-meta leading-relaxed text-ink-2">
        <span className="font-semibold text-danger">
          Queda poco espacio ({formatPercent(status.ratio)} usado).
        </span>{' '}
        Estás en {formatBytes(status.usage)} de {formatBytes(status.quota)} disponibles en este
        navegador. Quita algún documento antes de añadir otro.
      </p>
    </div>
  )
}
