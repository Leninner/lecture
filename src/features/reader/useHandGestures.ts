import { type RefObject, useEffect, useRef, useState } from 'react'
import { featuresOf, Trail } from '../../lib/gestures/features'
import type { Point } from '../../lib/gestures/pose'
import { SignClassifier, SignEngine, type SignLabel, type SignOutput, SIGNS, Vote } from '../../lib/gestures/signs'
import { type Action, route } from '../../lib/gestures/visual'
import { chooseHand, startTracker, type TrackedHand, type Tracker, TrackerFailure } from '../../lib/gestures/tracker'
import { useGestures } from '../../store/gestures'
import { useReader } from '../../store/reader'
import { markAt } from './lineMark'
import { cancelVisual, inVisual, markVisual, moveLine, moveWord, startVisual } from './visualSelect'

/** Lo que mueve cada J o K con el multiplicador en 1: unos tres renglones.
 *  Sostenida, la letra repite como una tecla y el texto corre seguido. */
const STEP_PX = 72
/** Qué parte de lo pendiente se recorre en cada fotograma de pantalla: las
 *  pulsaciones llegan a saltos y escribirlas tal cual se notaría. */
const EASE = 0.25
/** Dónde se lee cuando el ratón no está sobre el papel: el primer tercio de la
 *  ventana, el mismo criterio que la página actual del contador. */
const READING_LINE = 0.33

interface Options {
  enabled: boolean
  axis: 'x' | 'y'
  snapping: boolean
  insetTop: number
}

/** Señas sobre el lector: conecta cámara, clasificador, motor y scroller. Vive
 *  en la lista de páginas porque es la dueña del scroller y sabe si encaja. */
export function useHandGestures(scroller: RefObject<HTMLElement | null>, options: Options): void {
  const active = useGestures((s) => s.active)
  const onboarding = useGestures((s) => s.onboarding)
  const [hidden, setHidden] = useState(() => document.visibilityState === 'hidden')
  const opts = useRef(options)
  useEffect(() => {
    opts.current = options
  })

  // Pestaña oculta = cámara apagada del todo, no solo en pausa: así se apaga
  // también el piloto y deja de gastar.
  useEffect(() => {
    const onChange = () => setHidden(document.visibilityState === 'hidden')
    document.addEventListener('visibilitychange', onChange)
    return () => document.removeEventListener('visibilitychange', onChange)
  }, [])

  // Dónde está el ratón: con la regla encendida, es el renglón que se lee.
  const pointer = useRef<{ x: number; y: number } | null>(null)
  useEffect(() => {
    const el = scroller.current
    if (!el) return
    const onMove = (event: PointerEvent) => {
      if (event.pointerType !== 'touch') pointer.current = { x: event.clientX, y: event.clientY }
    }
    const onLeave = () => {
      pointer.current = null
    }
    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerleave', onLeave)
    return () => {
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerleave', onLeave)
    }
  }, [scroller])

  useEffect(() => {
    if (!options.enabled || !active || onboarding || hidden) return
    const el = scroller.current
    if (!el) return

    const store = useGestures
    const classifier = new SignClassifier(store.getState().samples)
    const engine = new SignEngine()
    const vote = new Vote()
    const trail = new Trail()
    let tracker: Tracker | null = null
    let cancelled = false
    /** Píxeles que el dedo ha pedido y aún no se han recorrido. */
    let pending = 0
    let frame = 0
    /** Posición con decimales: `scrollTop` redondea, y a poca velocidad cada
     *  fotograma avanzaría menos de un píxel y no se movería nunca. */
    let exact = 0
    let written = -1
    let lastActivity = performance.now()
    let shown: Pick<SignOutput, 'sign' | 'hand' | 'holding' | 'progress'> | null = null

    const read = () => (opts.current.axis === 'y' ? el.scrollTop : el.scrollLeft)
    const write = (value: number) => {
      if (opts.current.axis === 'y') el.scrollTop = value
      else el.scrollLeft = value
    }

    const glide = () => {
      frame = 0
      if (cancelled || Math.abs(pending) < 0.5) {
        pending = 0
        return
      }
      const step = pending * EASE
      pending -= step
      exact = Math.max(0, exact + step)
      write(exact)
      written = read()
      frame = window.requestAnimationFrame(glide)
    }

    /** Desplaza `px` (positivo avanza), repartido en varios fotogramas. Donde
     *  la hoja encaja no hay scroll fino: se pasa hoja entera. */
    const scrollBy = (px: number) => {
      if (opts.current.snapping) {
        useReader.getState().stepSlot(px > 0 ? 1 : -1, true)
        return
      }
      // Si alguien movió el scroll por su cuenta, se sigue desde ahí.
      if (!frame || Math.abs(read() - written) > 2) {
        exact = read()
        written = exact
      }
      pending += px
      if (!frame) frame = window.requestAnimationFrame(glide)
    }
    const view = () => (opts.current.axis === 'y' ? el.clientHeight : el.clientWidth)

    /** El punto que se lee: el ratón si está sobre el papel, o la línea de
     *  lectura si no. */
    const readingPoint = (): { x: number; y: number } => {
      const view = el.getBoundingClientRect()
      const p = pointer.current
      if (p && p.x >= view.left && p.x <= view.right && p.y >= view.top && p.y <= view.bottom) {
        return p
      }
      const top = view.top + opts.current.insetTop
      return { x: view.left + view.width / 2, y: top + (view.bottom - top) * READING_LINE }
    }

    const publish = (out: SignOutput) => {
      const progress = Math.round(out.progress * 20) / 20
      if (
        shown &&
        shown.sign === out.sign &&
        shown.hand === out.hand &&
        shown.holding === out.holding &&
        shown.progress === progress
      ) {
        return
      }
      shown = { sign: out.sign, hand: out.hand, holding: out.holding, progress }
      store.setState(shown)
    }

    const mark = () => {
      const at = readingPoint()
      void markAt(at.x, at.y).then((done) => {
        store
          .getState()
          .say(
            done === 'selection'
              ? 'Selección resaltada'
              : done === 'line'
                ? 'Renglón resaltado'
                : 'No hay texto que resaltar ahí',
          )
      })
    }

    const leaveVisual = () => {
      cancelVisual()
      store.setState({ visual: false })
    }

    const run = (action: Action) => {
      switch (action.type) {
        case 'scroll':
          return scrollBy(action.dir * STEP_PX * store.getState().speed)
        case 'half':
          return scrollBy((action.dir * view()) / 2)
        case 'enter': {
          const at = readingPoint()
          if (startVisual(at.x, at.y)) {
            store.setState({ visual: true })
            store.getState().say('-- VISUAL --')
          } else store.getState().say('No hay texto aquí')
          return
        }
        case 'cancel':
          leaveVisual()
          return
        case 'word':
          moveWord(action.dir)
          return
        case 'line':
          moveLine(action.dir)
          return
        case 'markLine':
          return mark()
        case 'markSelection':
          store.setState({ visual: false })
          void markVisual().then((done) => store.getState().say(done ? 'Selección resaltada' : 'No había nada que resaltar'))
          return
        case 'none':
          return
      }
    }

    const onFrame = (t: number, hands: TrackedHand[]) => {
      if (cancelled) return
      // Solo la mano con la que se grabó; la otra no existe para el lector.
      const hand = chooseHand(hands, store.getState().handLabel)
      const points: Point[] | null = hand?.points ?? null
      const world = hand?.world ?? null
      let label: ReturnType<Vote['push']> = null
      if (points) {
        trail.push(t, points)
        const raw = classifier.classify(featuresOf({ points, world }, trail), trail.speed()).label
        label = vote.push(raw)
      } else {
        trail.reset()
        vote.reset()
      }
      const out = engine.update(t, points !== null, label === 'rest' ? null : label)
      publish(out)
      if (out.hand) lastActivity = t
      for (const event of out.events) run(route(inVisual() ? 'visual' : 'normal', event.key))

      const minutes = store.getState().autoOff
      if (minutes > 0 && t - lastActivity > minutes * 60_000) {
        store.getState().toggle(false)
        store.getState().say('Gestos apagados por inactividad')
      }
    }

    // Escape también sale del modo visual, como en nvim.
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && inVisual()) leaveVisual()
    }
    window.addEventListener('keydown', onKey)
    // Una letra «reconocida» sin cámara: para las pruebas y para depurar el
    // modo visual sin tener que hacer la seña.
    const onSign = (event: Event) => {
      const key = (event as CustomEvent<unknown>).detail
      if (typeof key === 'string' && key in SIGNS) run(route(inVisual() ? 'visual' : 'normal', key as SignLabel))
    }
    window.addEventListener('lecture:sign', onSign)

    store.setState({ status: 'loading', error: null })
    startTracker({ onFrame })
      .then((t) => {
        if (cancelled) {
          t.stop()
          return
        }
        tracker = t
        lastActivity = performance.now()
        store.setState({ status: 'on', stream: t.stream })
      })
      .catch((error: unknown) => {
        if (cancelled) return
        store.setState({
          active: false,
          status: 'error',
          error: error instanceof TrackerFailure ? error.code : 'model',
        })
      })

    return () => {
      cancelled = true
      tracker?.stop()
      window.cancelAnimationFrame(frame)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('lecture:sign', onSign)
      if (inVisual()) cancelVisual()
      const s = store.getState()
      store.setState({
        stream: null,
        hand: false,
        sign: null,
        holding: null,
        progress: 0,
        visual: false,
        status: s.status === 'error' ? 'error' : s.active ? 'loading' : 'off',
      })
    }
  }, [scroller, options.enabled, active, onboarding, hidden])
}
