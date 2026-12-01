import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowLeftIcon,
  CheckIcon,
  CopyIcon,
  NoteIcon,
  SpeakerIcon,
  StopIcon,
  TranslateIcon,
  TrashIcon,
} from '../../components/icons'
import { Tooltip } from '../../components/Tooltip'
import { HIGHLIGHTS, highlightDot } from '../../lib/highlights'
import { canSpeak, speak, stopSpeaking } from '../../lib/speech'
import { type FailureKind, labelOf, MAX_CHARS } from '../../lib/translate'
import { useAnnotations } from '../../store/annotations'
import { useTranslationPrefs } from '../../store/translation'
import { useTranslation } from './useTranslation'

/** Aire entre la selección y el popover. */
const GAP = 10
/** Margen mínimo contra el borde de la ventana. */
const MARGIN = 8

const MESSAGES: Record<FailureKind, string> = {
  offline: 'Sin conexión. La traducción necesita red.',
  quota: 'Se acabó la cuota de traducción de hoy.',
  'too-long': 'La selección es demasiado larga para traducir.',
  unsupported: 'Ese par de idiomas no está disponible.',
  failed: 'No se pudo traducir.',
}

const BUTTON =
  'grid size-[26px] place-items-center rounded-ctl transition-colors duration-150 ease-out'

/** Flotante sobre la selección (pantalla 03). Va `fixed` y fuera del scroller:
 *  `.textLayer` tiene `overflow: clip` y ahí dentro se recortaría.
 *
 *  Tiene dos estados en la misma caja: las herramientas de siempre y la
 *  traducción. Un componente aparte tendría que repetir el colocado, la
 *  animación y el descarte. */
export function HighlightPopover() {
  const draft = useAnnotations((s) => s.draft)
  const lastColor = useAnnotations((s) => s.color)
  const copied = useAnnotations((s) => s.copied)
  const translating = useAnnotations((s) => s.translating)
  const apply = useAnnotations((s) => s.apply)
  const addNote = useAnnotations((s) => s.addNote)
  const copyQuote = useAnnotations((s) => s.copyQuote)
  const remove = useAnnotations((s) => s.remove)
  const setTranslating = useAnnotations((s) => s.setTranslating)

  const from = useTranslationPrefs((s) => s.from)
  const to = useTranslationPrefs((s) => s.to)

  const ref = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState<{ left: number; top: number } | null>(null)
  const [copiedTranslation, setCopiedTranslation] = useState(false)
  const copyTimer = useRef(0)

  const box = draft?.box ?? null

  // Una selección a caballo entre dos páginas se traduce entera: son dos
  // trozos, pero una sola frase.
  const source =
    draft === null || draft.kind === 'area'
      ? ''
      : draft.kind === 'text'
        ? draft.slices.map((slice) => slice.quote).join(' ')
        : (draft.quote ?? '')

  const { state, run } = useTranslation(source, from, to)

  useEffect(() => () => window.clearTimeout(copyTimer.current), [])

  // Solo suena al pulsar el botón. Si la selección cambia o se cierra, se calla.
  const [speaking, setSpeaking] = useState(false)
  useEffect(() => {
    stopSpeaking()
    setSpeaking(false)
  }, [source])
  useEffect(() => () => stopSpeaking(), [])

  const toggleSpeech = useCallback(() => {
    if (speaking) {
      stopSpeaking()
      setSpeaking(false)
      return
    }
    setSpeaking(true)
    speak(source, { onEnd: () => setSpeaking(false) })
  }, [speaking, source])

  const copyTranslation = useCallback(async (value: string) => {
    try {
      await navigator.clipboard.writeText(value)
    } catch {
      // Sin permiso de portapapeles no hay nada que confirmar.
      return
    }
    setCopiedTranslation(true)
    window.clearTimeout(copyTimer.current)
    copyTimer.current = window.setTimeout(() => setCopiedTranslation(false), 1400)
  }, [])

  // Se mide ya pintado y se recoloca antes de que el navegador dibuje: si no
  // cabe encima de la selección, se pasa debajo, y siempre dentro de la ventana.
  // La vista y el estado entran en las dependencias porque la tarjeta de
  // traducción no mide lo mismo que la barra, ni cargando que resuelta.
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || !box) {
      setAt(null)
      return
    }
    const { width, height } = el.getBoundingClientRect()
    let top = box.y - height - GAP
    if (top < MARGIN) top = Math.min(box.bottom + GAP, window.innerHeight - height - MARGIN)
    const left = Math.min(
      Math.max(MARGIN, box.x + box.width / 2 - width / 2),
      window.innerWidth - width - MARGIN,
    )
    setAt({ left, top: Math.max(MARGIN, top) })
  }, [box, translating, state.status])

  if (!draft || !box) return null

  const editing = draft.kind === 'edit'
  const current = editing ? draft.color : lastColor
  const tooLong = source.trim().length > MAX_CHARS
  const canTranslate = draft.kind !== 'area' && source.trim() !== ''

  return (
    <div
      ref={ref}
      data-annotations-ui
      role={translating ? 'dialog' : 'toolbar'}
      aria-label={translating ? 'Traducción' : editing ? 'Anotación' : 'Subrayar la selección'}
      className={`fixed z-50 animate-pop rounded-panel bg-surface px-3 py-2.5 shadow-popover ${
        translating
          ? 'flex w-[calc(var(--read-size)*20)] max-w-[calc(100vw-16px)] flex-col gap-2'
          : 'flex items-center gap-2.5'
      }`}
      style={{
        left: at?.left ?? box.x,
        top: at?.top ?? box.y,
        visibility: at ? 'visible' : 'hidden',
      }}
    >
      {translating ? (
        <>
          <header className="flex items-center gap-2">
            <Tooltip label="Volver">
              <button
                type="button"
                aria-label="Volver a las opciones de la selección"
                onClick={() => setTranslating(false)}
                className={`${BUTTON} bg-fill text-ink-2 hover:bg-fill-hover hover:text-ink`}
              >
                <ArrowLeftIcon className="size-[15px]" />
              </button>
            </Tooltip>
            <span className="text-meta font-medium text-ink-3">
              {labelOf(from)} → {labelOf(to)}
            </span>
            <span className="flex-1" />
            {/* Se oye el original mientras se lee la traducción: no depende de
                que la traducción haya llegado, ni de la red. */}
            {canSpeak ? (
              <Tooltip label={speaking ? 'Detener' : 'Pronunciar en inglés'}>
                <button
                  type="button"
                  aria-label={speaking ? 'Detener pronunciación' : 'Pronunciar en inglés'}
                  aria-pressed={speaking}
                  onClick={toggleSpeech}
                  className={`${BUTTON} ${
                    speaking
                      ? 'bg-accent-soft text-accent-ink'
                      : 'bg-fill text-ink-2 hover:bg-fill-hover hover:text-ink'
                  }`}
                >
                  {speaking ? (
                    <StopIcon className="size-[15px]" />
                  ) : (
                    <SpeakerIcon className="size-[15px]" />
                  )}
                </button>
              </Tooltip>
            ) : null}
            {state.status === 'done' ? (
              <Tooltip label={copiedTranslation ? 'Copiado' : 'Copiar traducción'}>
                <button
                  type="button"
                  aria-label="Copiar traducción"
                  onClick={() => void copyTranslation(state.text)}
                  className={`${BUTTON} ${
                    copiedTranslation
                      ? 'bg-accent-soft text-accent-ink'
                      : 'bg-fill text-ink-2 hover:bg-fill-hover hover:text-ink'
                  }`}
                >
                  {copiedTranslation ? (
                    <CheckIcon className="size-[15px]" />
                  ) : (
                    <CopyIcon className="size-[15px]" />
                  )}
                </button>
              </Tooltip>
            ) : null}
          </header>

          {/* La traducción llega después de pulsar y nadie mira dos veces. */}
          <div aria-live="polite" className="max-h-[40vh] overflow-y-auto">
            {state.status === 'loading' ? (
              <p className="text-meta text-ink-3">Traduciendo…</p>
            ) : state.status === 'done' ? (
              <p className="read-text leading-[1.55] text-ink">{state.text}</p>
            ) : state.status === 'error' ? (
              <div className="flex flex-col items-start gap-1.5">
                <p className="text-meta text-ink-2">{MESSAGES[state.kind]}</p>
                {state.kind === 'failed' || state.kind === 'offline' ? (
                  <button
                    type="button"
                    onClick={run}
                    className="text-meta font-semibold text-accent-ink hover:text-accent-hover"
                  >
                    Reintentar
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        </>
      ) : (
        <>
          <div className="flex gap-2">
            {HIGHLIGHTS.map((highlight) => (
              <Tooltip key={highlight.id} label={highlight.label} keys={highlight.shortcut}>
                <button
                  type="button"
                  aria-label={`${editing ? 'Cambiar a' : 'Subrayar en'} ${highlight.label.toLowerCase()}`}
                  aria-pressed={editing ? highlight.id === current : undefined}
                  onClick={() => void apply(highlight.id)}
                  className="size-[22px] rounded-full ring-1 ring-black/5 transition-transform duration-150 ease-out hover:scale-110"
                  style={{
                    background: highlightDot(highlight.id),
                    boxShadow:
                      highlight.id === current
                        ? '0 0 0 1px var(--c-surface), 0 0 0 3px var(--c-accent)'
                        : undefined,
                  }}
                />
              </Tooltip>
            ))}
          </div>

          <span aria-hidden className="h-5 w-px bg-hairline" />

          <Tooltip label={editing ? 'Editar nota' : 'Añadir nota'}>
            <button
              type="button"
              aria-label={editing ? 'Editar nota' : 'Añadir nota'}
              onClick={() => void addNote()}
              className={`${BUTTON} bg-fill text-ink-2 hover:bg-fill-hover hover:text-ink`}
            >
              <NoteIcon className="size-[15px]" />
            </button>
          </Tooltip>

          {editing ? (
            <Tooltip label="Quitar subrayado">
              <button
                type="button"
                aria-label="Quitar subrayado"
                onClick={() => void remove(draft.id)}
                className={`${BUTTON} bg-fill text-ink-2 hover:bg-danger-soft hover:text-danger`}
              >
                <TrashIcon className="size-[15px]" />
              </button>
            </Tooltip>
          ) : null}

          {canTranslate ? (
            <Tooltip
              label={tooLong ? `Más de ${MAX_CHARS} caracteres` : `Traducir al ${labelOf(to).toLowerCase()}`}
            >
              <button
                type="button"
                aria-label="Traducir la selección"
                // `aria-disabled` y no `disabled`: a un botón deshabilitado
                // Chrome no le manda eventos de ratón, así que el tooltip que
                // explica el porqué no llegaría a salir nunca. Pulsarlo abre la
                // tarjeta con el motivo, sin pedir nada: `translate()` corta por
                // el tope antes de tocar la caché o la red.
                aria-disabled={tooLong}
                onClick={() => {
                  setTranslating(true)
                  // Ya resuelto se enseña tal cual: repetirlo solo parpadearía
                  // un «Traduciendo…» para acabar en lo mismo.
                  if (state.status === 'idle' || state.status === 'error') run()
                }}
                className={`${BUTTON} bg-fill ${
                  tooLong
                    ? 'cursor-not-allowed text-ink-4'
                    : 'text-ink-2 hover:bg-fill-hover hover:text-ink'
                }`}
              >
                <TranslateIcon className="size-[15px]" />
              </button>
            </Tooltip>
          ) : null}

          {canSpeak && canTranslate ? (
            <Tooltip label={speaking ? 'Detener' : 'Pronunciar en inglés'}>
              <button
                type="button"
                aria-label={speaking ? 'Detener pronunciación' : 'Pronunciar en inglés'}
                aria-pressed={speaking}
                onClick={toggleSpeech}
                className={`${BUTTON} ${
                  speaking
                    ? 'bg-accent-soft text-accent-ink'
                    : 'bg-fill text-ink-2 hover:bg-fill-hover hover:text-ink'
                }`}
              >
                {speaking ? <StopIcon className="size-[15px]" /> : <SpeakerIcon className="size-[15px]" />}
              </button>
            </Tooltip>
          ) : null}

          {draft.kind === 'area' ? null : (
            <Tooltip label={copied ? 'Copiado' : 'Copiar cita'}>
              <button
                type="button"
                aria-label="Copiar cita"
                onClick={() => void copyQuote()}
                className={`${BUTTON} ${
                  copied
                    ? 'bg-accent-soft text-accent-ink'
                    : 'bg-fill text-ink-2 hover:bg-fill-hover hover:text-ink'
                }`}
              >
                {copied ? <CheckIcon className="size-[15px]" /> : <CopyIcon className="size-[15px]" />}
              </button>
            </Tooltip>
          )}
        </>
      )}
    </div>
  )
}
