import type { SignLabel } from './signs'
import { type Action, type Mode, route } from './visual'

/** El tutorial de nvim de la bienvenida: un texto corto donde las señas hacen
 *  lo mismo que en el lector, con misiones en orden. Puro: el estado entra, el
 *  estado sale, y la pantalla solo lo pinta. */

export const SAMPLE: readonly string[][] = [
  'El invierno llegó a la costa antes de lo previsto',
  'y las barcas quedaron amarradas durante semanas',
  'en el puerto del pueblo.',
].map((line) => line.split(' '))

export interface Mark {
  from: number
  to: number
}

export interface TutorialState {
  mode: Mode
  /** Renglón que se lee en modo normal. */
  line: number
  /** Palabras (índice global) del modo visual. */
  anchor: number
  head: number
  marked: Mark[]
}

export const TUTORIAL_START: TutorialState = { mode: 'normal', line: 0, anchor: 0, head: 0, marked: [] }

/** Índice global de la primera palabra de cada renglón. */
const OFFSETS = SAMPLE.reduce<number[]>((acc, _line, i) => [...acc, i === 0 ? 0 : acc[i - 1]! + SAMPLE[i - 1]!.length], [])
const TOTAL = SAMPLE.reduce((n, line) => n + line.length, 0)

export const lineOf = (word: number): number => {
  let line = 0
  OFFSETS.forEach((start, i) => {
    if (word >= start) line = i
  })
  return line
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

export function applyAction(state: TutorialState, action: Action): TutorialState {
  const last = SAMPLE.length - 1
  switch (action.type) {
    case 'scroll':
      return { ...state, line: clamp(state.line + action.dir, 0, last) }
    case 'half':
      return state.mode === 'visual'
        ? state
        : { ...state, line: action.dir > 0 ? last : 0 }
    case 'enter': {
      const first = OFFSETS[state.line]!
      return { ...state, mode: 'visual', anchor: first, head: first }
    }
    case 'cancel':
      return { ...state, mode: 'normal' }
    case 'word': {
      const head = clamp(state.head + action.dir, 0, TOTAL - 1)
      return { ...state, head, line: lineOf(head) }
    }
    case 'line': {
      const from = lineOf(state.head)
      const to = clamp(from + action.dir, 0, last)
      if (to === from) return state
      const column = state.head - OFFSETS[from]!
      const head = OFFSETS[to]! + Math.min(column, SAMPLE[to]!.length - 1)
      return { ...state, head, line: to }
    }
    case 'markLine': {
      const from = OFFSETS[state.line]!
      return { ...state, marked: [...state.marked, { from, to: from + SAMPLE[state.line]!.length - 1 }] }
    }
    case 'markSelection': {
      const from = Math.min(state.anchor, state.head)
      const to = Math.max(state.anchor, state.head)
      return { ...state, mode: 'normal', line: lineOf(state.head), marked: [...state.marked, { from, to }] }
    }
    case 'none':
      return state
  }
}

export const press = (state: TutorialState, key: SignLabel): TutorialState =>
  applyAction(state, route(state.mode, key))

/** Las misiones, en orden. Cada una se cumple con su letra, tantas veces como
 *  pide. Solo actúa la letra que se pide: cualquier otra se ignora, para que
 *  una seña que se cuela al cambiar de figura no estropee el texto. */
export interface Task {
  key: SignLabel
  times: number
  text: string
}

export const TASKS: readonly Task[] = [
  { key: 'j', times: 1, text: 'Baja un renglón' },
  { key: 'k', times: 1, text: 'Vuelve a subir' },
  { key: 'v', times: 1, text: 'Entra al modo visual' },
  { key: 'w', times: 2, text: 'Elige dos palabras más' },
  { key: 'b', times: 1, text: 'Quita una' },
  { key: 'm', times: 1, text: 'Márcalas' },
]

export interface TutorialProgress {
  state: TutorialState
  task: number
  count: number
}

export const PROGRESS_START: TutorialProgress = { state: TUTORIAL_START, task: 0, count: 0 }

/** La letra que pide la misión en curso, o `null` si ya no queda ninguna. */
export const expectedKey = (progress: TutorialProgress): SignLabel | null => TASKS[progress.task]?.key ?? null

export function step(progress: TutorialProgress, key: SignLabel): TutorialProgress {
  const task = TASKS[progress.task]
  if (!task || task.key !== key) return progress
  const state = press(progress.state, key)
  const count = progress.count + 1
  return count >= task.times ? { state, task: progress.task + 1, count: 0 } : { ...progress, state, count }
}

export const tutorialDone = (progress: TutorialProgress): boolean => progress.task >= TASKS.length
