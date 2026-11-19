import { useEffect, useRef } from 'react'
import { CloseIcon, HandIcon } from '../../components/icons'
import { Spinner } from '../../components/Spinner'
import { Tooltip } from '../../components/Tooltip'
import { actionOf, SIGNS } from '../../lib/gestures/signs'
import { ERROR_TEXT, useGestures } from '../../store/gestures'

export function GestureButton() {
  const active = useGestures((s) => s.active)
  const status = useGestures((s) => s.status)
  const toggle = useGestures((s) => s.toggle)

  return (
    <Tooltip label={active ? 'Apagar señas' : 'Leer con señas'} keys="G">
      <button
        type="button"
        aria-label="Leer con señas"
        aria-pressed={active}
        onClick={() => toggle()}
        className={`grid size-[30px] place-items-center rounded-btn transition-colors duration-150 ease-out ${
          active ? 'bg-accent-soft text-accent-ink' : 'bg-fill text-ink-2 hover:bg-fill-hover'
        }`}
      >
        {status === 'loading' ? <Spinner className="size-4" /> : <HandIcon className="size-[17px]" />}
      </button>
    </Tooltip>
  )
}

function Preview({ stream }: { stream: MediaStream }) {
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const video = ref.current
    if (!video) return
    video.srcObject = stream
    void video.play().catch(() => {})
    return () => {
      video.srcObject = null
    }
  }, [stream])
  return (
    <video
      ref={ref}
      muted
      playsInline
      aria-hidden
      className="size-9 shrink-0 -scale-x-100 rounded-full bg-fill object-cover"
    />
  )
}

/** Anillo que se llena mientras se sostiene un gesto. */
function Ring({ progress }: { progress: number }) {
  const r = 15
  const c = 2 * Math.PI * r
  return (
    <svg viewBox="0 0 36 36" className="pointer-events-none absolute inset-0 size-9 -rotate-90" aria-hidden>
      <circle cx="18" cy="18" r={r} fill="none" stroke="currentColor" strokeWidth="2.5" className="text-accent" strokeDasharray={c} strokeDashoffset={c * (1 - progress)} strokeLinecap="round" />
    </svg>
  )
}

/** El indicador: abajo a la izquierda, lejos del dock y de las anotaciones.
 *  Dice qué ve la cámara, cuánto falta para que un gesto sostenido actúe y qué
 *  acaba de pasar. Sin él, cuando algo no responde no hay forma de saber si
 *  es la mano, la luz o el umbral. */
export function GestureHud() {
  const active = useGestures((s) => s.active)
  const status = useGestures((s) => s.status)
  const error = useGestures((s) => s.error)
  const stream = useGestures((s) => s.stream)
  const preview = useGestures((s) => s.preview)
  const hand = useGestures((s) => s.hand)
  const sign = useGestures((s) => s.sign)
  const visual = useGestures((s) => s.visual)
  const holding = useGestures((s) => s.holding)
  const progress = useGestures((s) => s.progress)
  const flash = useGestures((s) => s.flash)
  const toggle = useGestures((s) => s.toggle)

  const toast = flash?.text ?? null

  const failed = status === 'error' && error
  if (!active && !failed && !toast) return null

  let glyph: string | null = null
  let text = 'Muestra la mano a la cámara'
  if (status === 'loading') text = 'Encendiendo la cámara…'
  else if (failed) text = ERROR_TEXT[error]
  else if (hand && sign) {
    glyph = sign.toUpperCase()
    text = `${SIGNS[sign].vim} · ${actionOf(sign, visual) ?? 'solo en modo visual'}`
  } else if (visual) text = 'W B palabra · J K renglón · M marca · V sale'
  else if (hand) text = 'Haz una letra: J K D U V M'

  return (
    <div className="pointer-events-none fixed bottom-4 left-4 z-40 flex max-w-[calc(100vw-32px)] flex-col items-start gap-2 pb-[env(safe-area-inset-bottom)]">
      {toast ? (
        <div
          key={flash?.nonce}
          role="status"
          className="animate-fade-up rounded-full bg-tooltip px-3 py-1.5 text-meta font-[550] text-tooltip-fg shadow-tooltip"
        >
          {toast}
        </div>
      ) : null}

      {active || failed ? (
        <div
          className="pointer-events-auto flex items-center gap-2.5 rounded-full bg-surface py-1.5 pr-1.5 pl-1.5 shadow-popover"
        >
          <span className="relative grid size-9 shrink-0 place-items-center">
            {preview && stream ? (
              <Preview stream={stream} />
            ) : status === 'loading' ? (
              <Spinner className="size-4 text-ink-4" />
            ) : (
              <span
                aria-hidden
                className={`grid size-9 place-items-center rounded-full text-[17px] font-strong ${
                  glyph ? 'bg-accent text-white' : hand ? 'bg-accent-soft text-accent-ink' : 'bg-fill text-ink-3'
                }`}
              >
                {glyph ?? <HandIcon className="size-[18px]" />}
              </span>
            )}
            {holding ? <Ring progress={progress} /> : null}
          </span>
          <span className={`flex max-w-[280px] flex-col text-meta leading-snug ${failed ? 'text-danger' : 'text-ink-2'}`}>
            {visual && !failed ? (
              <span className="font-mono text-eyebrow font-semibold text-accent-ink">-- VISUAL --</span>
            ) : null}
            {text}
          </span>
          <button
            type="button"
            aria-label={failed ? 'Cerrar aviso' : 'Apagar señas'}
            onClick={() => (failed ? useGestures.setState({ status: 'off', error: null }) : toggle(false))}
            className="grid size-7 shrink-0 place-items-center rounded-full text-ink-3 transition-colors duration-150 ease-out hover:bg-fill-hover hover:text-ink"
          >
            <CloseIcon className="size-[15px]" />
          </button>
        </div>
      ) : null}
    </div>
  )
}
