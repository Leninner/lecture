import { useEffect, useRef } from 'react'
import { ChevronDownIcon, ChevronUpIcon, CloseIcon, SearchIcon } from '../../components/icons'
import { Spinner } from '../../components/Spinner'
import { useReader } from '../../store/reader'

/** Espera a que se deje de teclear: cada pulsación recorre el documento entero. */
const DEBOUNCE = 220

export function SearchField({ full = false }: { full?: boolean }) {
  const search = useReader((s) => s.search)
  const openSearch = useReader((s) => s.openSearch)
  const setQuery = useReader((s) => s.setQuery)
  const runQuery = useReader((s) => s.runQuery)
  const stepMatch = useReader((s) => s.stepMatch)
  const input = useRef<HTMLInputElement>(null)

  // El atajo ⌘F solo levanta la bandera; enfocar es cosa del campo.
  useEffect(() => {
    if (search.open) input.current?.focus()
  }, [search.open])

  useEffect(() => {
    const timer = window.setTimeout(runQuery, DEBOUNCE)
    return () => window.clearTimeout(timer)
  }, [search.query, runQuery])

  const total = search.matches.length
  const empty = search.query.trim().length > 0 && !search.running && total === 0

  return (
    <div
      className={`flex h-[30px] items-center gap-2 rounded-btn bg-fill px-2.5 text-label transition-[width] duration-200 ease-out ${
        full ? 'w-full' : search.open ? 'w-[320px]' : 'w-[220px]'
      } ${empty ? 'ring-1 ring-danger/40' : ''}`}
    >
      <SearchIcon className="size-4 shrink-0 text-ink-4" />
      <input
        ref={input}
        value={search.query}
        type="search"
        aria-label="Buscar en el documento"
        placeholder="Buscar en el documento"
        onFocus={() => openSearch(true)}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            stepMatch(event.shiftKey ? -1 : 1)
          }
          if (event.key === 'Escape') {
            event.preventDefault()
            openSearch(false)
            event.currentTarget.blur()
          }
        }}
        className="min-w-0 flex-1 bg-transparent text-ink outline-none placeholder:text-ink-4 [&::-webkit-search-cancel-button]:hidden"
      />

      {search.running ? <Spinner className="size-3.5 shrink-0 text-ink-4" /> : null}

      {total > 0 ? (
        <>
          <span className="tnum shrink-0 text-meta text-ink-3">
            {search.current + 1} de {total}
          </span>
          <span className="flex shrink-0 items-center">
            <button
              type="button"
              aria-label="Coincidencia anterior"
              onClick={() => stepMatch(-1)}
              className="grid size-5 place-items-center rounded-ctl text-ink-3 hover:bg-fill-hover hover:text-ink"
            >
              <ChevronUpIcon className="size-3.5" />
            </button>
            <button
              type="button"
              aria-label="Coincidencia siguiente"
              onClick={() => stepMatch(1)}
              className="grid size-5 place-items-center rounded-ctl text-ink-3 hover:bg-fill-hover hover:text-ink"
            >
              <ChevronDownIcon className="size-3.5" />
            </button>
          </span>
        </>
      ) : empty ? (
        <span className="shrink-0 text-meta text-ink-4">Nada</span>
      ) : search.open ? null : (
        <span className="shrink-0 text-eyebrow tracking-normal text-ink-dim normal-case">⌘F</span>
      )}

      {search.open ? (
        <button
          type="button"
          aria-label="Cerrar la búsqueda"
          onClick={() => openSearch(false)}
          className="grid size-5 shrink-0 place-items-center rounded-ctl text-ink-3 hover:bg-fill-hover hover:text-ink"
        >
          <CloseIcon className="size-3.5" />
        </button>
      ) : null}
    </div>
  )
}
