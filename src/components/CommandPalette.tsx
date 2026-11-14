import { useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { listDocuments } from '../lib/db'
import { fold } from '../lib/search'
import { type Command, usePalette } from '../store/palette'
import { useRoute } from '../store/route'
import { useNight } from '../store/nightLight'
import { THEME_OPTIONS, useTheme } from '../store/theme'
import { CommandIcon, SearchIcon } from './icons'

/** Un comando entra si la consulta aparece en su texto o en su grupo, con el
 *  mismo plegado que la búsqueda del documento: «pagina» encuentra «Página». */
const matches = (command: Command, needle: string): boolean =>
  needle === '' || fold(`${command.label} ${command.group}`).includes(needle)

function Palette() {
  const toggle = usePalette((s) => s.toggle)
  const source = usePalette((s) => s.source)
  const route = useRoute((s) => s.route)
  const go = useRoute((s) => s.go)
  const setPref = useTheme((s) => s.setPref)
  const warm = useNight((s) => s.warm)
  const toggleWarm = useNight((s) => s.toggleWarm)

  const [query, setQuery] = useState('')
  const [at, setAt] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)

  const documents = useLiveQuery(() => listDocuments(), [])

  const commands = useMemo<Command[]>(() => {
    const close = (run: () => void) => () => {
      toggle(false)
      run()
    }
    // Primero lo de la pantalla en la que se está; luego lo de siempre.
    const list: Command[] = [...(source?.(query) ?? [])]

    for (const doc of documents ?? []) {
      list.push({
        id: `doc:${doc.id}`,
        label: doc.title,
        group: 'Documentos',
        run: close(() => go({ name: 'reader', docId: doc.id })),
      })
    }

    if (route.name !== 'library') {
      list.push({
        id: 'library',
        label: 'Ir a la biblioteca',
        group: 'Ir a',
        run: close(() => go({ name: 'library' })),
      })
    }
    if (route.name !== 'settings') {
      list.push({
        id: 'settings',
        label: 'Ajustes',
        group: 'Ir a',
        run: close(() => go({ name: 'settings' })),
      })
    }

    for (const option of THEME_OPTIONS) {
      list.push({
        id: `theme:${option.value}`,
        label: `Tema: ${option.label.toLowerCase()}`,
        group: 'Apariencia',
        run: close(() => setPref(option.value)),
      })
    }

    list.push({
      id: 'warm',
      label: warm ? 'Quitar tono cálido' : 'Poner tono cálido',
      group: 'Apariencia',
      run: close(toggleWarm),
    })

    return list
  }, [documents, source, query, route, go, setPref, toggle, warm, toggleWarm])

  const shown = useMemo(() => {
    const needle = fold(query.trim())
    return commands.filter((command) => matches(command, needle))
  }, [commands, query])

  const index = Math.min(at, Math.max(0, shown.length - 1))

  // Al moverse con el teclado, la fila elegida tiene que seguir a la vista.
  useEffect(() => {
    listRef.current?.querySelector('[data-at="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [index, shown.length])

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      toggle(false)
      return
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (shown.length === 0) return
      const step = event.key === 'ArrowDown' ? 1 : shown.length - 1
      setAt((v) => (Math.min(v, shown.length - 1) + step) % shown.length)
      return
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      shown[index]?.run()
    }
  }

  let group = ''

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-[12vh]">
      <button
        type="button"
        aria-label="Cerrar la paleta de comandos"
        onClick={() => toggle(false)}
        className="absolute inset-0 animate-fade-in bg-black/35"
      />
      <div
        role="dialog"
        aria-label="Paleta de comandos"
        onKeyDown={onKeyDown}
        className="relative flex w-full max-w-[560px] animate-pop flex-col overflow-hidden rounded-card bg-panel shadow-window"
      >
        <div className="flex h-12 shrink-0 items-center gap-2.5 border-b border-hairline px-4">
          <SearchIcon className="size-4 shrink-0 text-ink-4" />
          <input
            autoFocus
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setAt(0)
            }}
            placeholder="Busca un documento o una acción"
            aria-label="Busca un documento o una acción"
            className="min-w-0 flex-1 bg-transparent text-lead text-ink outline-none placeholder:text-ink-4"
          />
          <CommandIcon className="size-4 shrink-0 text-ink-dim" />
        </div>

        {shown.length === 0 ? (
          <p className="px-4 py-8 text-center text-body text-ink-3">Nada que hacer con eso.</p>
        ) : (
          <div ref={listRef} className="max-h-[52vh] overflow-y-auto p-2">
            {shown.map((command, i) => {
              const header = command.group !== group
              group = command.group
              return (
                <div key={command.id}>
                  {header ? <p className="px-2 pt-3 pb-1.5 eyebrow first:pt-1">{group}</p> : null}
                  <button
                    type="button"
                    data-at={i === index || undefined}
                    onPointerMove={() => setAt(i)}
                    onClick={() => command.run()}
                    className={`flex w-full items-center gap-3 rounded-btn px-2.5 py-2 text-left transition-colors duration-100 ease-out ${
                      i === index ? 'bg-fill text-ink' : 'text-ink-2'
                    }`}
                  >
                    <span className="min-w-0 flex-1 truncate text-label">{command.label}</span>
                    {command.hint ? (
                      <span className="shrink-0 text-eyebrow tracking-normal normal-case text-ink-4">
                        {command.hint}
                      </span>
                    ) : null}
                  </button>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

/** El contenido se monta solo al abrirse, así que cada vez empieza en blanco
 *  sin tener que reiniciar nada a mano. */
export function CommandPalette() {
  const open = usePalette((s) => s.open)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const mod = event.metaKey || event.ctrlKey
      if (mod && !event.altKey && (event.key === 'k' || event.key === 'K')) {
        event.preventDefault()
        usePalette.getState().toggle()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  return open ? <Palette /> : null
}
