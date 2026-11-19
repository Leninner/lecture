import { ChevronDownIcon } from '../../components/icons'
import { actionOf, SIGN_CREDIT, SIGN_LABELS, signImage, SIGNS, type Trigger } from '../../lib/gestures/signs'
import { useGestures } from '../../store/gestures'
import { useSidePanel } from '../../store/sidePanel'

const HOW: Record<Trigger, string> = {
  repeat: 'Mantén para repetir',
  once: 'Una vez',
  hold: 'Mantén ½ s',
}

/** Chuleta de las señas al pie del panel de anotaciones: la forma oficial de
 *  cada letra, qué hace y su tecla de nvim. Solo con las señas encendidas. La
 *  que la cámara ve en este momento se ilumina, para saber si te la está
 *  reconociendo. */
export function SignHelp() {
  const active = useGestures((s) => s.active)
  const sign = useGestures((s) => s.sign)
  const progress = useGestures((s) => s.progress)
  const holding = useGestures((s) => s.holding)
  const openOnboarding = useGestures((s) => s.openOnboarding)
  const visual = useGestures((s) => s.visual)
  const open = useSidePanel((s) => s.signsOpen)
  const toggle = useSidePanel((s) => s.toggleSigns)
  const notesOpen = useSidePanel((s) => s.notesOpen)

  if (!active) return null

  // Con las anotaciones abiertas, como mucho la mitad del panel; plegadas,
  // todo el sitio que dejan.
  const room = !open ? 'shrink-0' : notesOpen ? 'max-h-[50%] min-h-0 shrink-0' : 'min-h-0 flex-1'

  return (
    <section aria-label="Señas" className={`flex flex-col border-t border-hairline ${room}`}>
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="flex shrink-0 items-center gap-2 px-4 py-3 text-left transition-colors duration-150 hover:bg-fill"
      >
        <h2 className="text-body font-strong tracking-[-0.01em]">Señas</h2>
        {visual ? (
          <span className="rounded-[5px] bg-accent px-1.5 py-px font-mono text-eyebrow font-semibold text-white">
            -- VISUAL --
          </span>
        ) : null}
        <span className="flex-1" />
        <ChevronDownIcon className={`size-4 text-ink-3 transition-transform duration-200 ${open ? '' : 'rotate-180'}`} />
      </button>

      {open ? (
        <div className="flex min-h-0 flex-col gap-1 overflow-y-auto px-2.5 pb-3">
          <ul className="flex flex-col gap-1">
            {SIGN_LABELS.map((l) => {
              const info = SIGNS[l]
              const seen = sign === l
              const action = actionOf(l, visual)
              return (
                <li
                  key={l}
                  className={`flex items-center gap-3 rounded-panel px-1.5 py-1.5 transition-[background-color,opacity] duration-150 ${
                    seen ? 'bg-accent-soft' : ''
                  } ${action ? '' : 'opacity-45'}`}
                >
                  <span
                    className={`relative block size-12 shrink-0 rounded-[10px] bg-white transition-shadow duration-150 ${
                      seen ? 'ring-2 ring-accent' : 'ring-1 ring-black/5'
                    }`}
                  >
                    <img src={signImage(l)} alt={`Seña de la letra ${l.toUpperCase()} en LSEC`} className="size-full object-contain p-1" draggable={false} />
                    {seen && holding === l ? (
                      <span className="absolute inset-x-1 bottom-1 h-1 overflow-hidden rounded-full bg-black/10">
                        <span className="block h-full bg-accent" style={{ width: `${progress * 100}%` }} />
                      </span>
                    ) : null}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="flex items-center gap-1.5">
                      <span className="text-label font-strong text-ink">{l.toUpperCase()}</span>
                      <span className="truncate text-label text-ink-2">{action ?? actionOf(l, true)}</span>
                    </span>
                    <span className="text-meta text-ink-4">{action ? HOW[info.trigger] : 'Solo en modo visual'}</span>
                  </span>
                  <kbd className="shrink-0 rounded-[6px] bg-fill px-1.5 py-0.5 font-mono text-meta text-ink-3 ring-1 ring-hairline ring-inset">
                    {info.vim}
                  </kbd>
                </li>
              )
            })}
          </ul>
          <div className="flex items-center justify-between gap-2 px-1.5 pt-1.5">
            <span className="text-[10px] leading-tight text-ink-4">{SIGN_CREDIT}</span>
            <button
              type="button"
              onClick={() => openOnboarding()}
              className="shrink-0 rounded-btn px-2 py-1 text-meta font-[550] text-ink-3 transition-colors duration-150 hover:bg-fill-hover hover:text-ink"
            >
              Volver a grabar
            </button>
          </div>
        </div>
      ) : null}
    </section>
  )
}
