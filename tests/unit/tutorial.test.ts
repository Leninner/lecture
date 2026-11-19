import { describe, expect, test } from 'vitest'
import type { SignLabel } from '../../src/lib/gestures/signs'
import {
  press,
  PROGRESS_START,
  SAMPLE,
  step,
  TASKS,
  TUTORIAL_START,
  tutorialDone,
} from '../../src/lib/gestures/tutorial'

const play = (keys: SignLabel[]) => keys.reduce(step, PROGRESS_START)

describe('tutorial de nvim', () => {
  test('J y K mueven el renglón sin salirse del texto', () => {
    expect(press(TUTORIAL_START, 'k').line).toBe(0)
    expect(press(TUTORIAL_START, 'j').line).toBe(1)
    const bottom = [...'jjjjj'].reduce((s, k) => press(s, k as SignLabel), TUTORIAL_START)
    expect(bottom.line).toBe(SAMPLE.length - 1)
  })

  test('V elige desde la primera palabra del renglón; W y B mueven la cabeza', () => {
    const second = press(TUTORIAL_START, 'j')
    const visual = press(second, 'v')
    expect(visual.mode).toBe('visual')
    expect(visual.anchor).toBe(SAMPLE[0]!.length)
    const two = press(press(visual, 'w'), 'w')
    expect(two.head - two.anchor).toBe(2)
    expect(press(two, 'b').head - two.anchor).toBe(1)
  })

  test('en visual, J baja la cabeza al renglón siguiente en la misma columna', () => {
    const s = press(press(press(TUTORIAL_START, 'v'), 'w'), 'j')
    expect(s.head).toBe(SAMPLE[0]!.length + 1)
    expect(s.line).toBe(1)
  })

  test('M marca lo elegido y vuelve a normal; V cancela sin marcar', () => {
    const marked = [...'vwwm'].reduce((s, k) => press(s, k as SignLabel), TUTORIAL_START)
    expect(marked.mode).toBe('normal')
    expect(marked.marked).toEqual([{ from: 0, to: 2 }])
    const cancelled = [...'vwv'].reduce((s, k) => press(s, k as SignLabel), TUTORIAL_START)
    expect(cancelled.mode).toBe('normal')
    expect(cancelled.marked).toEqual([])
  })

  test('una letra que no toca no hace nada, ni en el texto ni en las misiones', () => {
    const wrong = play(['w', 'v', 'd'])
    expect(wrong).toEqual(PROGRESS_START)
    const midway = play(['j', 'j', 'u'])
    expect(midway.task).toBe(1)
    expect(midway.state.line).toBe(1)
  })

  test('las misiones avanzan solo con su letra y se completan en orden', () => {
    const done = play(['j', 'k', 'v', 'w', 'w', 'b', 'm'])
    expect(tutorialDone(done)).toBe(true)
    expect(done.state.marked).toEqual([{ from: 0, to: 1 }])
    expect(TASKS.map((t) => t.key).join('')).toBe('jkvwbm')
  })

  test('una misión de dos veces cuenta las dos', () => {
    const one = play(['j', 'k', 'v', 'w'])
    expect(one.task).toBe(3)
    expect(one.count).toBe(1)
  })
})
