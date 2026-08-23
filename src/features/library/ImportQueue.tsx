import { useState } from 'react'
import { AlertIcon, ArrowRightIcon, LockIcon } from '../../components/icons'
import { Spinner } from '../../components/Spinner'
import { formatBytes } from '../../lib/format'
import { type ImportJob, useImports } from '../../store/imports'

const BUSY_LABEL: Record<string, string> = {
  reading: 'Leyendo el archivo…',
  opening: 'Abriendo el PDF…',
  rendering: 'Generando la portada…',
}

function PasswordRow({ job }: { job: ImportJob }) {
  const unlock = useImports((s) => s.unlock)
  const dismiss = useImports((s) => s.dismiss)
  const [password, setPassword] = useState('')
  const retry = job.phase.kind === 'password' && job.phase.retry

  return (
    <form
      className="flex flex-wrap items-center gap-2.5"
      onSubmit={(event) => {
        event.preventDefault()
        if (password) void unlock(job.id, password)
      }}
    >
      <input
        type="password"
        value={password}
        autoFocus
        onChange={(event) => setPassword(event.target.value)}
        placeholder="Contraseña"
        aria-label={`Contraseña de ${job.fileName}`}
        aria-invalid={retry}
        className={`h-11 min-w-0 flex-1 rounded-btn bg-fill px-3 text-label text-ink outline-none placeholder:text-ink-dim sm:h-[34px] ${
          retry ? 'ring-1 ring-danger' : ''
        }`}
      />
      <button
        type="submit"
        disabled={!password}
        className="flex h-11 items-center gap-1.5 rounded-btn bg-accent px-3.5 text-label font-semibold text-white transition-opacity duration-150 ease-out hover:bg-accent-hover disabled:opacity-40 sm:h-[34px]"
      >
        Abrir
        <ArrowRightIcon className="size-4" />
      </button>
      <button
        type="button"
        onClick={() => dismiss(job.id)}
        className="h-11 rounded-btn px-2.5 text-label font-medium text-ink-3 hover:text-ink sm:h-[34px]"
      >
        Descartar
      </button>
    </form>
  )
}

function Row({ job }: { job: ImportJob }) {
  const dismiss = useImports((s) => s.dismiss)
  const { phase } = job

  const tone =
    phase.kind === 'failed'
      ? 'text-danger'
      : phase.kind === 'password'
        ? 'text-ink-2'
        : 'text-ink-3'

  return (
    <li className="flex flex-col gap-2.5 rounded-panel bg-surface p-3.5 shadow-card">
      <div className="flex items-center gap-2.5">
        <span className={`shrink-0 ${tone}`}>
          {phase.kind === 'failed' ? (
            <AlertIcon className="size-[18px]" />
          ) : phase.kind === 'password' ? (
            <LockIcon className="size-[18px]" />
          ) : (
            <Spinner className="size-[18px] text-accent" />
          )}
        </span>

        <span className="min-w-0 flex-1">
          <span className="block truncate text-label font-semibold tracking-[-0.01em]">
            {job.fileName}
          </span>
          <span className={`block text-meta ${tone}`}>
            {phase.kind === 'failed'
              ? phase.message
              : phase.kind === 'password'
                ? phase.retry
                  ? 'La contraseña no es correcta.'
                  : 'Este PDF está protegido con contraseña.'
                : `${BUSY_LABEL[phase.kind] ?? ''} · ${formatBytes(job.byteSize)}`}
          </span>
        </span>

        {phase.kind === 'failed' ? (
          <button
            type="button"
            onClick={() => dismiss(job.id)}
            className="shrink-0 rounded-btn px-2.5 py-1.5 text-label font-medium text-ink-3 hover:text-ink"
          >
            Descartar
          </button>
        ) : null}
      </div>

      {phase.kind === 'password' ? <PasswordRow job={job} /> : null}
    </li>
  )
}

export function ImportQueue({ jobs }: { jobs: ImportJob[] }) {
  if (jobs.length === 0) return null
  return (
    <ul className="mt-6 flex animate-fade-up flex-col gap-2.5">
      {jobs.map((job) => (
        <Row key={job.id} job={job} />
      ))}
    </ul>
  )
}
