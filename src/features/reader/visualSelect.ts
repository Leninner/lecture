import { useAnnotations } from '../../store/annotations'
import { gripAt, type Grip, type Lines, nextWord, spanOf } from './caret'
import { livePages } from './pageRegistry'
import { clearSelection, readRange } from './selection'

/** El modo visual de las señas, como el de nvim: un ancla fija y una cabeza
 *  que se mueve por palabras (W/B) o por renglones (J/K). Lo seleccionado se
 *  pinta como selección nativa, así se ve igual que con el ratón. */

let anchor: Grip | null = null
let head: Grip | null = null

/** Los divs de texto de todas las páginas vivas, en orden de lectura. */
function textDivs(): HTMLElement[] {
  const out: HTMLElement[] = []
  for (const handle of livePages()) {
    for (const div of handle.divs) {
      if (div.isConnected && /\S/.test(div.textContent ?? '')) out.push(div)
    }
  }
  return out
}

function paint(): boolean {
  if (!anchor || !head) return false
  const range = spanOf(anchor, head)
  if (!range) return false
  const selection = window.getSelection()
  selection?.removeAllRanges()
  selection?.addRange(range)
  // La cabeza manda: si se sale de la vista, la vista la sigue.
  head.div.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })
  return true
}

export const inVisual = (): boolean => anchor !== null

/** Entra con la palabra bajo el punto. `false` si ahí no hay texto. */
export function startVisual(x: number, y: number): boolean {
  const grip = gripAt(x, y, new WeakMap() as Lines)
  if (!grip || grip.end <= grip.start) return false
  anchor = grip
  head = grip
  return paint()
}

export function moveWord(dir: 1 | -1): boolean {
  if (!head) return false
  const next = nextWord(head, dir, textDivs())
  if (!next) return false
  head = next
  return paint()
}

/** El renglón de abajo o de arriba, en la misma columna: se busca por debajo
 *  (o por encima) de la cabeza hasta dar con un renglón distinto. */
export function moveLine(dir: 1 | -1): boolean {
  if (!head) return false
  const box = head.div.getBoundingClientRect()
  const cy = box.top + box.height / 2
  const x = box.left + Math.min(box.width / 2, 40)
  const cache = new WeakMap() as Lines
  for (let step = 1; step <= 8; step++) {
    const y = cy + dir * box.height * 0.7 * step
    const grip = gripAt(x, y, cache)
    if (!grip) continue
    const other = grip.div.getBoundingClientRect()
    const moved = (other.top + other.height / 2 - cy) * dir
    if (moved > box.height * 0.5) {
      head = grip
      return paint()
    }
  }
  return false
}

/** Resalta lo seleccionado con el último color y sale. */
export async function markVisual(): Promise<boolean> {
  const range = anchor && head ? spanOf(anchor, head) : null
  cancelVisual()
  if (!range) return false
  const read = readRange(range)
  if (read.slices.length === 0 || !read.box) return false
  const notes = useAnnotations.getState()
  notes.openDraft({ kind: 'text', slices: read.slices, box: read.box })
  await useAnnotations.getState().apply(notes.color)
  return true
}

export function cancelVisual(): void {
  anchor = null
  head = null
  clearSelection()
}
