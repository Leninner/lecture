import { type ComponentType, type ReactNode, type SVGProps, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ChevronUpIcon,
  CloseIcon,
  LockIcon,
  MarkerIcon,
} from '../../components/icons'
import { Spinner } from '../../components/Spinner'
import { featuresOf, Trail } from '../../lib/gestures/features'
import { BONES, handBox, type Point } from '../../lib/gestures/pose'
import {
  expectedKey,
  PROGRESS_START,
  step as advance,
  TASKS,
  type TutorialProgress,
  tutorialDone,
} from '../../lib/gestures/tutorial'
import {
  actionOf,
  isTrained,
  type Label,
  LABELS,
  MIN_SAMPLES,
  SIGN_CREDIT,
  SIGN_LABELS,
  SignClassifier,
  SignEngine,
  signImage,
  type SignLabel,
  SIGNS,
  TAKES,
  Vote,
} from '../../lib/gestures/signs'
import {
  chooseHand,
  type HandLabel,
  majorityLabel,
  startTracker,
  type TrackedHand,
  type Tracker,
  TrackerFailure,
  type TrackerError,
} from '../../lib/gestures/tracker'
import { ERROR_TEXT, useGestures } from '../../store/gestures'
import { NvimIntro, NvimTutorial } from './NvimLessons'

type Icon = ComponentType<SVGProps<SVGSVGElement>>

const ICONS: Partial<Record<SignLabel, Icon>> = {
  j: ChevronDownIcon,
  k: ChevronUpIcon,
  d: ChevronDownIcon,
  u: ChevronUpIcon,
  w: ArrowRightIcon,
  b: ArrowLeftIcon,
  m: MarkerIcon,
}

/** Los pasos, en orden. */
const WELCOME = 0
const NVIM = 1
const RECORD = 2
const PRACTICE = 3
const TUTORIAL = 4
const DONE = 5
const STEPS = 6
/** Ejemplos por toma: a ~15 fps, un par de segundos. Dos tomas por letra. */
const TAKE = Math.ceil(MIN_SAMPLES / TAKES) + 2
const TAKE_HINT = ['cerca de la cámara', 'más lejos']
const COUNTDOWN = 3
const COUNT_MS = 650
/** Fotogramas seguidos con la letra pedida para darla por hecha. */
const PRACTICE_STREAK = 4
const PRACTICE_ROUNDS = 2
/** Fotogramas con una letra equivocada para contarlo como confusión. */
const CONFUSED_FRAMES = 4
/** Tras cada letra aceptada en el tutorial, un respiro en el que no cuenta
 *  nada: es lo que tarda la mano en pasar a la siguiente figura sin que las
 *  formas intermedias se cuelen como letras. */
const TUTORIAL_PAUSE_MS = 1000
/** Cuánto se ve el aviso de «esa no es». */
const WRONG_MS = 1400

/** Lo que hace la letra, o su versión visual si en modo normal no hace nada. */
const labelOf = (l: SignLabel) => actionOf(l, false) ?? `${actionOf(l, true)} (visual)`

const nameOf = (label: Label) => (label === 'rest' ? 'Nada' : label.toUpperCase())

function shuffle<T>(list: T[]): T[] {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[out[i], out[j]] = [out[j]!, out[i]!]
  }
  return out
}

/** Recorta la mano del vídeo, en espejo como se ve, para usarla de
 *  referencia de la letra. */
function snapshot(video: HTMLVideoElement | null, points: Point[]): string | null {
  if (!video || video.videoWidth === 0) return null
  const box = handBox(points)
  const vw = video.videoWidth
  const vh = video.videoHeight
  const side = Math.min(Math.max(box.w * vw, box.h * vh), Math.min(vw, vh))
  // Los puntos vienen en espejo; el vídeo no.
  const cx = (1 - (box.x + box.w / 2)) * vw
  const cy = (box.y + box.h / 2) * vh
  const sx = Math.min(Math.max(0, cx - side / 2), vw - side)
  const sy = Math.min(Math.max(0, cy - side / 2), vh - side)
  const canvas = document.createElement('canvas')
  canvas.width = 160
  canvas.height = 160
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.translate(160, 0)
  ctx.scale(-1, 1)
  ctx.drawImage(video, sx, sy, side, side, 0, 0, 160, 160)
  return canvas.toDataURL('image/jpeg', 0.72)
}

function drawHand(canvas: HTMLCanvasElement | null, points: Point[] | null): void {
  if (!canvas) return
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const { width: w, height: h } = canvas
  ctx.clearRect(0, 0, w, h)
  if (!points) return
  ctx.lineCap = 'round'
  ctx.strokeStyle = 'rgba(255,255,255,0.9)'
  ctx.lineWidth = Math.max(2, w / 160)
  ctx.beginPath()
  for (const [a, b] of BONES) {
    ctx.moveTo(points[a]!.x * w, points[a]!.y * h)
    ctx.lineTo(points[b]!.x * w, points[b]!.y * h)
  }
  ctx.stroke()
  ctx.fillStyle = '#ffffff'
  for (const p of points) {
    ctx.beginPath()
    ctx.arc(p.x * w, p.y * h, Math.max(2.5, w / 110), 0, Math.PI * 2)
    ctx.fill()
  }
}

/* ───────────────────────── piezas ───────────────────────── */

function Progress({ step }: { step: number }) {
  return (
    <div className="flex gap-2" aria-label={`Paso ${step + 1} de ${STEPS}`}>
      {Array.from({ length: STEPS }, (_, i) => (
        <span
          key={i}
          className={`h-1.5 flex-1 rounded-full transition-colors duration-300 ${i <= step ? 'bg-accent' : 'bg-track'}`}
        />
      ))}
    </div>
  )
}

/** La imagen de una letra: la ilustración oficial de LSEC, con la letra en
 *  una esquina. Si ya la grabaste, tu foto al lado para compararlas. */
function SignFace({ label, size = 'md' }: { label: Label; size?: 'sm' | 'md' | 'lg' }) {
  const shot = useGestures((s) => s.snapshots[label])
  const box = size === 'lg' ? 'size-40' : size === 'sm' ? 'size-14' : 'size-20'
  const letter = size === 'lg' ? 'size-9 text-[19px]' : size === 'sm' ? 'size-5 text-[11px]' : 'size-6 text-[13px]'
  const thumb = size === 'lg' ? 'size-14' : size === 'sm' ? 'size-6' : 'size-8'
  if (label === 'rest') {
    return (
      <span aria-hidden className={`${box} grid place-items-center rounded-[18px] bg-accent-soft text-[34px]`}>
        ✋
      </span>
    )
  }
  return (
    <span className={`${box} relative block rounded-[18px] bg-white ring-1 ring-black/5`}>
      <img src={signImage(label)} alt={`Seña de la letra ${label.toUpperCase()} en LSEC`} className="size-full object-contain p-1.5" draggable={false} />
      <span className={`${letter} absolute top-1.5 left-1.5 grid place-items-center rounded-full bg-accent font-strong text-white`}>
        {label.toUpperCase()}
      </span>
      {shot ? (
        <img src={shot} alt="" title="Tu seña" className={`${thumb} absolute -right-2 -bottom-2 rounded-full object-cover ring-2 ring-surface`} />
      ) : null}
    </span>
  )
}

function Kbd({ children }: { children: string }) {
  return (
    <kbd className="rounded-[6px] bg-fill px-1.5 py-0.5 font-mono text-meta text-ink-2 ring-1 ring-hairline ring-inset">
      {children}
    </kbd>
  )
}

function SignCard({
  label,
  selected = false,
  done = false,
  compact = false,
  onClick,
}: {
  label: Label
  selected?: boolean
  done?: boolean
  /** Para la cuadrícula de grabar: nueve letras tienen que caber. */
  compact?: boolean
  onClick?: () => void
}) {
  const Icon = label === 'rest' ? null : ICONS[label]
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      aria-pressed={onClick ? selected : undefined}
      className={`relative flex flex-col items-center rounded-[18px] bg-surface px-2 transition-[box-shadow,transform] duration-150 ease-out ${
        compact ? 'gap-1.5 pt-2.5 pb-2' : 'gap-2.5 pt-4 pb-3'
      } ${
        selected ? 'ring-2 ring-accent shadow-card' : 'ring-1 ring-hairline shadow-hair'
      } ${onClick ? 'hover:-translate-y-0.5 hover:shadow-card' : ''}`}
    >
      {done ? (
        <span className="absolute top-2 right-2 grid size-5 place-items-center rounded-full bg-accent text-white">
          <CheckIcon className="size-3" strokeWidth={2.4} />
        </span>
      ) : null}
      <SignFace label={label} size={compact ? 'sm' : 'md'} />
      <span
        className={`flex items-center gap-1.5 text-center leading-tight font-semibold ${compact ? 'text-meta' : 'text-label'} ${
          selected ? 'text-accent-ink' : 'text-ink'
        }`}
      >
        {Icon && !compact ? <Icon className="size-4 shrink-0" /> : null}
        {label === 'rest' ? 'Nada' : labelOf(label)}
      </span>
      {label === 'rest' || compact ? null : <Kbd>{SIGNS[label].vim}</Kbd>}
    </Tag>
  )
}

/* ───────────────────────── pantalla ───────────────────────── */

type Phase = 'idle' | 'countdown' | 'recording'

/** Bienvenida de la lectura con señas: presenta las letras, graba tus
 *  ejemplos de cada una y te hace practicarlas. Dueña de la cámara mientras
 *  está abierta. */
export default function SignOnboarding() {
  const samples = useGestures((s) => s.samples)
  const record = useGestures((s) => s.record)
  const closeOnboarding = useGestures((s) => s.closeOnboarding)
  const stale = useGestures((s) => s.stale)
  const trained = isTrained(samples)

  const [start] = useState(() => (useGestures.getState().onboardingStart === 'practice' ? PRACTICE : WELCOME))
  const [step, setStep] = useState<number>(start)
  const [tutorial, setTutorial] = useState<TutorialProgress>(PROGRESS_START)
  const [cooling, setCooling] = useState(false)
  const [wrong, setWrong] = useState<{ got: SignLabel; want: SignLabel } | null>(null)
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [error, setError] = useState<TrackerError | null>(null)
  const [hand, setHand] = useState(false)

  // Grabación
  const firstMissing = () => LABELS.find((l) => (useGestures.getState().samples[l]?.length ?? 0) < MIN_SAMPLES)
  const [current, setCurrent] = useState<Label>(() => firstMissing() ?? 'j')
  const [phase, setPhase] = useState<Phase>('idle')
  const [count, setCount] = useState(COUNTDOWN)
  const [taken, setTaken] = useState(0)
  const [takeNo, setTakeNo] = useState(0)

  // Práctica
  const practiceList = () => shuffle(Array.from({ length: PRACTICE_ROUNDS }, () => [...SIGN_LABELS]).flat())
  const [targets, setTargets] = useState<SignLabel[]>(() => (start === PRACTICE ? practiceList() : []))
  const [hit, setHit] = useState(0)
  const [seen, setSeen] = useState<Label | null>(null)
  const [cheer, setCheer] = useState(false)
  /** Diagnóstico: pedida → vista → fotogramas. */
  const [confusions, setConfusions] = useState<Array<{ asked: SignLabel; seen: SignLabel; frames: number }>>([])

  const video = useRef<HTMLVideoElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const live = useRef({
    step,
    phase,
    current,
    buffer: [] as number[][],
    takeNo: 0,
    /** Qué mano se vio en cada fotograma grabado. */
    labels: [] as HandLabel[],
    shot: null as string | null,
    trail: new Trail(),
    vote: new Vote(),
    confused: new Map<string, number>(),
    engine: new SignEngine(),
    /** Lo que hace una letra en el tutorial; lo pone el componente. */
    onSign: (_key: SignLabel) => {},
    /** Hasta cuándo no cuenta ninguna seña en el tutorial. */
    pauseUntil: 0,
    tutorial: PROGRESS_START,
    classifier: start === PRACTICE ? new SignClassifier(useGestures.getState().samples) : (null as SignClassifier | null),
    target: null as SignLabel | null,
    streak: 0,
    lastSeen: null as Label | null,
    cheering: false,
  })

  useEffect(() => {
    live.current.step = step
  }, [step])

  const goTo = useCallback((n: number) => {
    // La práctica empieza con el modelo recién grabado.
    if (n === TUTORIAL) {
      live.current.classifier ??= new SignClassifier(useGestures.getState().samples)
      live.current.engine.reset()
      live.current.vote.reset()
      live.current.tutorial = PROGRESS_START
      live.current.pauseUntil = 0
      setTutorial(PROGRESS_START)
      setWrong(null)
      setCooling(false)
    }
    if (n === PRACTICE) {
      live.current.classifier = new SignClassifier(useGestures.getState().samples)
      live.current.confused = new Map()
      live.current.vote.reset()
      setTargets(practiceList())
      setHit(0)
      setConfusions([])
    }
    setStep(n)
  }, [])

  useEffect(() => {
    live.current.target = targets[hit] ?? null
    live.current.streak = 0
  }, [targets, hit])

  useEffect(() => {
    live.current.phase = phase
    live.current.current = current
  }, [phase, current])

  /** Cambiar de letra empieza sus tomas desde la primera. */
  const pick = useCallback((label: Label) => {
    live.current.buffer = []
    live.current.labels = []
    live.current.takeNo = 0
    setTakeNo(0)
    setCurrent(label)
  }, [])

  const finishTake = useCallback(() => {
    const l = live.current
    const label = l.current
    l.phase = 'idle'
    setPhase('idle')
    setTaken(0)
    // Primera toma: se queda en la misma letra para la segunda, más lejos.
    if (l.takeNo + 1 < TAKES) {
      l.takeNo++
      setTakeNo(l.takeNo)
      return
    }
    record(label, l.buffer, l.shot, majorityLabel(l.labels))
    l.shot = null
    const next = LABELS.find((x) => x !== label && (useGestures.getState().samples[x]?.length ?? 0) < MIN_SAMPLES)
    pick(next ?? label)
  }, [record, pick])

  // Cámara
  useEffect(() => {
    let tracker: Tracker | null = null
    let cancelled = false
    let shownHand = false

    const onFrame = (t: number, hands: TrackedHand[]) => {
      if (cancelled) return
      const l0 = live.current
      // Al grabar, la mano más cercana (y se anota cuál es). Después, solo esa.
      const hand = chooseHand(hands, l0.step === RECORD ? null : useGestures.getState().handLabel)
      const points: Point[] | null = hand?.points ?? null
      const world = hand?.world ?? null
      drawHand(canvas.current, points)
      const present = points !== null
      if (present !== shownHand) {
        shownHand = present
        setHand(present)
      }
      const l = live.current
      if (points) l.trail.push(t, points)
      else l.trail.reset()

      if (l.step === RECORD && l.phase === 'recording' && points) {
        l.buffer.push(featuresOf({ points, world }, l.trail))
        if (hand) l.labels.push(hand.label)
        const inTake = l.buffer.length - l.takeNo * TAKE
        if (l.takeNo === 0 && inTake === Math.floor(TAKE / 2)) l.shot = snapshot(video.current, points)
        setTaken(inTake)
        if (inTake >= TAKE) finishTake()
      }

      if ((l.step === PRACTICE || l.step === TUTORIAL) && l.classifier) {
        const raw = points ? l.classifier.classify(featuresOf({ points, world }, l.trail), l.trail.speed()).label : null
        const label = points ? l.vote.push(raw) : null
        if (!points) l.vote.reset()
        if (label !== l.lastSeen) {
          l.lastSeen = label
          setSeen(label)
        }
        if (l.step === TUTORIAL) {
          const out = l.engine.update(t, points !== null, label === 'rest' ? null : label)
          for (const event of out.events) {
            // Mantener una letra no cuenta como hacerla otra vez, y durante el
            // respiro tras un acierto no cuenta nada.
            if (event.repeat || t < l.pauseUntil) continue
            l.onSign(event.key)
          }
          return
        }
        if (l.target && label && label !== 'rest' && label !== l.target) {
          const key = `${l.target}>${label}`
          l.confused.set(key, (l.confused.get(key) ?? 0) + 1)
        }
        if (l.target && !l.cheering && label === l.target) {
          l.streak++
          if (l.streak >= PRACTICE_STREAK) {
            l.cheering = true
            setCheer(true)
            window.setTimeout(() => {
              l.cheering = false
              setCheer(false)
              setHit((h) => h + 1)
            }, 650)
          }
        } else if (label !== l.target) l.streak = 0
      }
    }

    startTracker({ onFrame })
      .then((t) => {
        if (cancelled) {
          t.stop()
          return
        }
        tracker = t
        setStream(t.stream)
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof TrackerFailure ? e.code : 'model')
      })

    return () => {
      cancelled = true
      tracker?.stop()
    }
  }, [finishTake])

  useEffect(() => {
    const el = video.current
    if (!el || !stream) return
    el.srcObject = stream
    void el.play().catch(() => {})
    return () => {
      el.srcObject = null
    }
  }, [stream])

  // Cuenta atrás: tiempo para formar la letra antes de grabar.
  useEffect(() => {
    if (phase !== 'countdown') return
    const id = window.setTimeout(() => {
      if (count > 1) {
        setCount(count - 1)
        return
      }
      setCount(0)
      setPhase('recording')
    }, COUNT_MS)
    return () => window.clearTimeout(id)
  }, [phase, count])

  const startTake = useCallback(() => {
    if (!stream || phase !== 'idle') return
    // Una toma 1 a medias de otra letra no cuenta.
    if (live.current.takeNo === 0) {
      live.current.buffer = []
      live.current.labels = []
    }
    setCount(COUNTDOWN)
    setTaken(0)
    setPhase('countdown')
  }, [stream, phase])

  const practiceDone = targets.length > 0 && hit >= targets.length

  // Tutorial: solo cuenta la letra que pide la misión. Otra cualquiera no
  // toca el texto; solo avisa un momento de cuál era.
  useEffect(() => {
    live.current.tutorial = tutorial
  }, [tutorial])

  const timers = useRef<{ wrong: number; pause: number }>({ wrong: 0, pause: 0 })
  useEffect(() => {
    const t = timers.current
    return () => {
      window.clearTimeout(t.wrong)
      window.clearTimeout(t.pause)
    }
  }, [])

  const onKey = useCallback((key: SignLabel, fromSign = false) => {
    const progress = live.current.tutorial
    const want = expectedKey(progress)
    if (!want) return
    if (key !== want) {
      setWrong({ got: key, want })
      window.clearTimeout(timers.current.wrong)
      timers.current.wrong = window.setTimeout(() => setWrong(null), WRONG_MS)
      return
    }
    const next = advance(progress, key)
    live.current.tutorial = next
    setTutorial(next)
    setWrong(null)
    if (fromSign) {
      live.current.pauseUntil = performance.now() + TUTORIAL_PAUSE_MS
      setCooling(true)
      window.clearTimeout(timers.current.pause)
      timers.current.pause = window.setTimeout(() => setCooling(false), TUTORIAL_PAUSE_MS)
    }
  }, [])
  useEffect(() => {
    live.current.onSign = (key) => onKey(key, true)
  }, [onKey])

  // Al acabar la práctica, las confusiones que pasaron de un destello.
  useEffect(() => {
    if (!practiceDone) return
    const list = [...live.current.confused.entries()]
      .filter(([, frames]) => frames >= CONFUSED_FRAMES)
      .map(([key, frames]) => {
        const [asked, seen] = key.split('>') as [SignLabel, SignLabel]
        return { asked, seen, frames }
      })
      .sort((a, b) => b.frames - a.frames)
    const id = window.setTimeout(() => setConfusions(list), 0)
    return () => window.clearTimeout(id)
  }, [practiceDone])

  const rerecord = (label: SignLabel) => {
    pick(label)
    goTo(RECORD)
  }
  const canContinue =
    step === RECORD ? trained && phase === 'idle' : step === PRACTICE ? practiceDone : step === TUTORIAL ? tutorialDone(tutorial) : true

  const next = useCallback(() => {
    if (step === DONE) closeOnboarding(true)
    else if (canContinue) goTo(step + 1)
  }, [step, canContinue, closeOnboarding, goTo])

  const back = () => {
    if (phase !== 'idle') return
    goTo(Math.max(0, step - 1))
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (step === TUTORIAL && !event.metaKey && !event.ctrlKey && !event.altKey) {
        const key = event.key.toLowerCase()
        if (key in SIGNS) {
          event.preventDefault()
          onKey(key as SignLabel)
          return
        }
        // En pleno modo visual, Escape no cierra la bienvenida por despiste.
        if (event.key === 'Escape' && tutorial.state.mode === 'visual') return
      }
      if (event.key === 'Escape') closeOnboarding(false)
      else if (event.key === ' ' && step === RECORD) {
        event.preventDefault()
        startTake()
      } else if (event.key === 'Enter') {
        event.preventDefault()
        next()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [step, startTake, next, closeOnboarding, onKey, tutorial.state.mode])

  const target = targets[hit] ?? null

  const title = useMemo(() => {
    if (step === WELCOME) return 'Lee con señas'
    if (step === NVIM) return 'nvim en un minuto'
    if (step === RECORD) return current === 'rest' ? 'Ahora, nada' : `Tu ${nameOf(current)}`
    if (step === TUTORIAL) return tutorialDone(tutorial) ? '¡Ya sabes nvim!' : (TASKS[tutorial.task]?.text ?? '')
    if (step === PRACTICE) return practiceDone ? (confusions.length ? 'Casi' : '¡Bien hecho!') : `Haz la ${target ? nameOf(target) : ''}`
    return 'Listo para leer'
  }, [step, current, practiceDone, target, confusions.length, tutorial])

  const subtitle =
    step === WELCOME
      ? stale
        ? 'El reconocimiento mejoró: vuelve a grabar tus señas'
        : 'Alfabeto LSEC · teclas de nvim'
      : step === NVIM
        ? 'Dos modos y ocho letras'
        : step === TUTORIAL
          ? wrong
            ? `Esa es la ${wrong.got.toUpperCase()} · te pido la ${wrong.want.toUpperCase()}`
            : cooling
              ? 'Bien · prepara la siguiente…'
              : 'Con tus señas, o con el teclado'
          : step === RECORD
        ? `Toma ${takeNo + 1}/${TAKES} · ${current === 'rest' ? 'mano relajada, muévela' : TAKE_HINT[takeNo]}`
        : step === PRACTICE
          ? practiceDone
            ? confusions.length
              ? 'Estas letras se confunden'
              : 'Ninguna confusión'
            : `${Math.min(hit, targets.length)} de ${targets.length}`
          : 'G enciende · V entra al modo visual'

  /** La seña que toca hacer, en grande sobre la cámara para copiarla. */
  const model: SignLabel | null =
    step === RECORD && current !== 'rest'
      ? current
      : step === PRACTICE && !practiceDone
        ? target
        : step === TUTORIAL
          ? (TASKS[tutorial.task]?.key ?? null)
          : null

  /* ── panel visual ── */
  const overlay =
    step === RECORD && phase === 'countdown' ? (
      <span key={count} className="animate-pop text-[96px] leading-none font-strong text-white drop-shadow-lg">
        {count || ''}
      </span>
    ) : step === RECORD && phase === 'recording' ? (
      <span className="rounded-full bg-black/45 px-4 py-2 text-label font-semibold text-white backdrop-blur">
        Grabando {Math.round((taken / TAKE) * 100)}%
      </span>
    ) : (step === PRACTICE || step === TUTORIAL) && seen && seen !== 'rest' ? (
      <span
        className={`grid size-24 place-items-center rounded-[26px] text-[52px] font-strong shadow-lg transition-colors duration-150 ${
          seen === model ? 'bg-white text-accent-ink' : 'bg-black/40 text-white backdrop-blur'
        }`}
      >
        {seen.toUpperCase()}
      </span>
    ) : null

  const visual = (
    <div className="relative flex min-h-[260px] flex-col items-center justify-center gap-5 overflow-hidden bg-[radial-gradient(120%_90%_at_0%_0%,#5fd39a_0%,var(--c-accent)_45%,#0b5a31_100%)] p-6 md:p-8">
      <span aria-hidden className="pointer-events-none absolute -top-16 -right-20 size-64 rounded-full bg-white/10 blur-2xl" />
      <span aria-hidden className="pointer-events-none absolute -bottom-24 -left-16 size-72 rounded-full bg-black/10 blur-2xl" />

      <span className="relative flex items-center gap-1.5 rounded-full bg-white/15 px-3.5 py-1.5 text-meta font-semibold text-white ring-1 ring-white/30 backdrop-blur">
        <LockIcon className="size-3.5" />
        Solo en tu equipo
      </span>

      <div className="relative aspect-[4/3] w-full max-w-[420px] overflow-hidden rounded-[22px] bg-black/25 shadow-[0_20px_50px_-12px_rgb(0_0_0/0.45)] ring-1 ring-white/25">
        <video ref={video} muted playsInline aria-hidden className="absolute inset-0 size-full -scale-x-100 object-cover" />
        <canvas ref={canvas} width={480} height={360} aria-hidden className="absolute inset-0 size-full" />
        <div className="absolute inset-0 grid place-items-center">
          {error ? (
            <p className="max-w-[80%] rounded-panel bg-black/50 px-4 py-3 text-center text-label text-white">
              {ERROR_TEXT[error]}
            </p>
          ) : !stream ? (
            <Spinner className="size-6 text-white" />
          ) : (
            overlay
          )}
        </div>
        {model ? (
          <span key={model} className="absolute top-3 left-3 block size-24 animate-pop rounded-[16px] bg-white p-1 shadow-lg sm:size-28">
            <img src={signImage(model)} alt={`Así se hace la ${model.toUpperCase()}`} className="size-full object-contain" draggable={false} />
          </span>
        ) : null}
        {step === RECORD && phase === 'recording' ? (
          <span className="absolute inset-x-0 bottom-0 h-1.5 bg-white/25">
            <span className="block h-full bg-white transition-[width] duration-75" style={{ width: `${(taken / TAKE) * 100}%` }} />
          </span>
        ) : null}
        {cheer ? (
          <span className="absolute inset-0 grid animate-fade-in place-items-center bg-accent/55">
            <span className="grid size-20 animate-pop place-items-center rounded-full bg-white text-accent-ink">
              <CheckIcon className="size-10" strokeWidth={2.6} />
            </span>
          </span>
        ) : null}
      </div>

      <span className={`relative text-label font-medium text-white/85 transition-opacity ${stream && !hand ? 'opacity-100' : 'opacity-0'}`}>
        Muestra la mano a la cámara
      </span>
    </div>
  )

  /* ── contenido ── */
  let body: ReactNode
  let actionBar: ReactNode = null
  if (step === NVIM) {
    body = <NvimIntro />
  } else if (step === TUTORIAL) {
    body = <NvimTutorial progress={tutorial} />
  } else if (step === WELCOME || step === DONE) {
    body = (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {SIGN_LABELS.map((l) => (
          <SignCard key={l} label={l} />
        ))}
      </div>
    )
  } else if (step === RECORD) {
    body = (
      <div className="grid grid-cols-3 gap-2.5">
        {LABELS.map((l) => (
          <SignCard
            key={l}
            label={l}
            compact
            selected={l === current}
            done={(samples[l]?.length ?? 0) >= MIN_SAMPLES}
            onClick={phase === 'idle' ? () => pick(l) : undefined}
          />
        ))}
      </div>
    )
    // El botón de grabar queda fuera del scroll: siempre a mano.
    actionBar = (
      <button
        type="button"
        onClick={startTake}
        disabled={!stream || phase !== 'idle'}
        className="flex h-12 items-center justify-center gap-2 rounded-full bg-ink text-body font-semibold text-surface transition-opacity duration-150 disabled:opacity-40"
      >
        <span className={`size-2.5 rounded-full ${phase === 'recording' ? 'animate-pulse bg-danger' : 'bg-danger'}`} />
        {phase === 'idle'
          ? takeNo > 0
            ? `Grabar ${nameOf(current)} · toma ${takeNo + 1}`
            : (samples[current]?.length ?? 0) >= MIN_SAMPLES
              ? `Grabar ${nameOf(current)} otra vez`
              : `Grabar ${nameOf(current)}`
          : phase === 'countdown'
            ? 'Prepara la seña…'
            : 'Grabando…'}
      </button>
    )
  } else {
    body = (
      <div className="flex flex-col items-center gap-6">
        {target && !practiceDone ? (
          <div className="flex flex-col items-center gap-3">
            <SignFace label={target} size="lg" />
            <span className="flex items-center gap-2 text-lead font-semibold">
              {labelOf(target)}
              <Kbd>{SIGNS[target].vim}</Kbd>
            </span>
          </div>
        ) : confusions.length ? (
          <ul className="flex w-full flex-col gap-2">
            {confusions.map((c) => (
              <li
                key={`${c.asked}${c.seen}`}
                className="flex items-center gap-3 rounded-[18px] bg-surface p-2.5 ring-1 ring-hairline"
              >
                <SignFace label={c.asked} />
                <ArrowRightIcon className="size-5 shrink-0 text-ink-4" />
                <span className="grid size-12 shrink-0 place-items-center rounded-[14px] bg-danger-soft text-[22px] font-strong text-danger">
                  {c.seen.toUpperCase()}
                </span>
                <span className="flex-1" />
                <button
                  type="button"
                  onClick={() => rerecord(c.asked)}
                  className="h-9 shrink-0 rounded-full bg-ink px-4 text-label font-semibold text-surface"
                >
                  Regrabar {c.asked.toUpperCase()}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <span className="grid size-28 place-items-center rounded-full bg-accent-soft text-accent-ink">
            <CheckIcon className="size-14" strokeWidth={2.2} />
          </span>
        )}
        <div className="flex flex-wrap justify-center gap-1.5">
          {targets.map((t, i) => (
            <span
              key={`${t}-${i}`}
              className={`size-2.5 rounded-full transition-colors duration-200 ${
                i < hit ? 'bg-accent' : i === hit ? 'bg-ink-3' : 'bg-track'
              }`}
            />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Leer con señas"
      className="fixed inset-0 z-[60] flex animate-fade-in overflow-y-auto bg-[radial-gradient(100%_80%_at_100%_0%,color-mix(in_srgb,var(--c-accent)_35%,transparent),transparent_70%),radial-gradient(80%_70%_at_0%_100%,color-mix(in_srgb,var(--c-accent)_22%,transparent),transparent_70%)] bg-canvas/90 p-0 backdrop-blur-md sm:p-6"
    >
      <div className="m-auto grid min-h-dvh w-full max-w-[1080px] overflow-hidden bg-surface shadow-window sm:min-h-0 sm:rounded-[28px] md:h-[min(760px,calc(100dvh-48px))] md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        {visual}

        <div className="flex min-h-0 flex-col gap-6 p-6 sm:p-9">
          <div className="flex items-center gap-4">
            <div className="flex-1">
              <Progress step={step} />
            </div>
            <button
              type="button"
              aria-label="Cerrar"
              onClick={() => closeOnboarding(false)}
              className="grid size-10 shrink-0 place-items-center rounded-full text-ink-3 ring-1 ring-hairline transition-colors duration-150 hover:bg-fill-hover hover:text-ink"
            >
              <CloseIcon className="size-[18px]" />
            </button>
          </div>

          <div key={`${step}-${step === RECORD ? current : step === PRACTICE ? hit : step === TUTORIAL ? tutorial.task : ''}`} className="flex animate-fade-up flex-col gap-2">
            <h2 className="text-[34px] leading-[1.08] font-strong tracking-[-0.03em] text-ink sm:text-[40px]">{title}</h2>
            <p className="text-lead text-ink-3">{subtitle}</p>
          </div>

          {/* Solo esto se desplaza si no cabe: título, progreso y botones
              quedan siempre a la vista. */}
          <div className="-mx-2 min-h-0 flex-1 overflow-y-auto px-2 py-1">{body}</div>
          {actionBar}

          <div className="flex items-center justify-between gap-3">
            <span className="flex flex-col text-label font-medium text-ink-3">
              Paso {step + 1}/{STEPS}
              <span className="text-[10px] font-normal text-ink-4">{SIGN_CREDIT}</span>
            </span>
            <div className="flex items-center gap-2.5">
              {step > 0 ? (
                <button
                  type="button"
                  onClick={back}
                  className="flex h-11 items-center gap-1.5 rounded-full px-5 text-body font-semibold text-ink-2 ring-1 ring-hairline transition-colors duration-150 hover:bg-fill-hover"
                >
                  <ChevronRightIcon className="size-4 rotate-180" />
                  Atrás
                </button>
              ) : null}
              {(step === PRACTICE && !practiceDone) || (step === TUTORIAL && !tutorialDone(tutorial)) ? (
                <button
                  type="button"
                  onClick={() => goTo(step + 1)}
                  className="h-11 rounded-full px-4 text-body font-medium text-ink-3 transition-colors duration-150 hover:text-ink"
                >
                  Saltar
                </button>
              ) : null}
              <button
                type="button"
                onClick={next}
                disabled={!canContinue}
                className="flex h-11 items-center gap-1.5 rounded-full bg-accent px-6 text-body font-semibold text-white shadow-card transition-[background-color,opacity] duration-150 hover:bg-accent-hover disabled:opacity-40"
              >
                {step === DONE ? 'Empezar a leer' : 'Continuar'}
                <ChevronRightIcon className="size-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
