import type { SignLabel } from './signs'

export type Mode = 'normal' | 'visual'

export type Action =
  | { type: 'scroll'; dir: 1 | -1 }
  | { type: 'half'; dir: 1 | -1 }
  | { type: 'enter' }
  | { type: 'cancel' }
  | { type: 'word'; dir: 1 | -1 }
  | { type: 'line'; dir: 1 | -1 }
  | { type: 'markLine' }
  | { type: 'markSelection' }
  | { type: 'none' }

/** Qué hace cada letra según el modo, como nvim. Puro: el lector decide cómo
 *  se hace cada acción y si sale bien (entrar al visual puede fallar si no hay
 *  texto). */
export function route(mode: Mode, key: SignLabel): Action {
  switch (key) {
    case 'j':
      return mode === 'visual' ? { type: 'line', dir: 1 } : { type: 'scroll', dir: 1 }
    case 'k':
      return mode === 'visual' ? { type: 'line', dir: -1 } : { type: 'scroll', dir: -1 }
    case 'd':
      return { type: 'half', dir: 1 }
    case 'u':
      return { type: 'half', dir: -1 }
    case 'w':
      return mode === 'visual' ? { type: 'word', dir: 1 } : { type: 'none' }
    case 'b':
      return mode === 'visual' ? { type: 'word', dir: -1 } : { type: 'none' }
    case 'v':
      return mode === 'visual' ? { type: 'cancel' } : { type: 'enter' }
    case 'm':
      return mode === 'visual' ? { type: 'markSelection' } : { type: 'markLine' }
  }
}
