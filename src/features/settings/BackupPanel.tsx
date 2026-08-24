import { useEffect, useRef, useState } from 'react'
import { DownloadIcon, UploadIcon } from '../../components/icons'
import { exportLibrary } from '../../lib/backup'
import { wipeEverything } from '../../lib/db'
import { applyBackup, countInvalid, type ImportSummary, parseBackup } from '../../lib/import'

const Action = ({
  icon,
  label,
  onClick,
}: {
  icon: React.ReactNode
  label: string
  onClick: () => void
}) => (
  <button
    type="button"
    onClick={onClick}
    className="flex flex-1 items-center justify-center gap-2 rounded-btn bg-fill py-2.5 text-label font-semibold text-ink transition-colors duration-150 ease-out hover:bg-fill-hover"
  >
    {icon}
    {label}
  </button>
)

/** Cuenta las anotaciones importadas en una frase, sin números a cero: decir
 *  «0 actualizadas» no informa de nada. */
function describe(summary: ImportSummary): string {
  const parts: string[] = []
  if (summary.added > 0) parts.push(`${summary.added} nuevas`)
  if (summary.updated > 0) parts.push(`${summary.updated} actualizadas`)
  if (summary.unchanged > 0) parts.push(`${summary.unchanged} sin cambios`)
  return parts.length > 0 ? parts.join(' · ') : 'No había nada nuevo que traer.'
}

export function BackupPanel() {
  const [summary, setSummary] = useState<ImportSummary | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [armed, setArmed] = useState(false)
  const picker = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!armed) return
    const timer = window.setTimeout(() => setArmed(false), 3500)
    return () => window.clearTimeout(timer)
  }, [armed])

  const load = async (file: File) => {
    setSummary(null)
    setError(null)
    const text = await file.text()
    const parsed = parseBackup(text)
    if (!parsed.ok) {
      setError(parsed.message)
      return
    }
    const result = await applyBackup(parsed.backup)
    setSummary({ ...result, invalid: countInvalid(text, parsed.backup) })
  }

  return (
    <div className="flex flex-col gap-2.5">
      <h2 className="eyebrow">Copia de seguridad</h2>

      <div className="flex gap-2.5">
        <Action
          icon={<DownloadIcon className="size-4" />}
          label="Exportar todo"
          onClick={() => void exportLibrary()}
        />
        <Action
          icon={<UploadIcon className="size-4" />}
          label="Importar…"
          onClick={() => picker.current?.click()}
        />
      </div>

      <input
        ref={picker}
        type="file"
        accept="application/json,.json"
        aria-label="Importar una copia de Lecture XI"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) void load(file)
        }}
      />

      <p className="text-meta leading-[1.55] text-ink-3">
        El JSON lleva tus anotaciones y los datos de cada documento, no los PDFs: pesan demasiado
        para meterlos dentro. Al importar se emparejan con los PDFs que ya tengas aquí.
      </p>

      {error ? (
        <p role="alert" className="rounded-btn bg-danger-soft px-3 py-2.5 text-meta text-danger">
          {error}
        </p>
      ) : null}

      {summary ? (
        <div role="status" className="rounded-btn bg-accent-soft px-3 py-2.5 text-meta text-ink-2">
          <p className="font-[550] text-accent-ink">{describe(summary)}</p>
          {summary.orphaned > 0 ? (
            <p className="mt-1">
              {summary.orphaned} sin documento en esta biblioteca (
              {summary.orphanTitles.join(', ')}). Añade esos PDFs y vuelve a importar.
            </p>
          ) : null}
          {summary.invalid > 0 ? (
            <p className="mt-1">{summary.invalid} registros del archivo estaban mal formados.</p>
          ) : null}
        </div>
      ) : null}

      <button
        type="button"
        onClick={() => {
          if (!armed) return setArmed(true)
          setArmed(false)
          setSummary(null)
          void wipeEverything()
        }}
        aria-label={armed ? 'Confirmar borrar todos los datos' : 'Borrar todos los datos'}
        className={`mt-1 rounded-btn py-2.5 text-label font-semibold transition-colors duration-150 ease-out ${
          armed ? 'bg-danger text-white' : 'bg-fill text-danger hover:bg-danger-soft'
        }`}
      >
        {armed ? 'Sí, borrarlo todo' : 'Borrar datos'}
      </button>
    </div>
  )
}
