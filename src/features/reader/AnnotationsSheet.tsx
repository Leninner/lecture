import { useRef, useState } from 'react'
import { SignHelp } from '../signs/SignHelp'
import { Annotations } from './Annotations'

/** Arrastre mínimo para que cuente como cierre. */
const DISMISS = 110
/** …o un gesto corto pero rápido, en px/ms. */
const FLICK = 0.6

/** Pantalla 07: el panel de anotaciones como hoja arrastrable. El asa y la
 *  cabecera arrastran; la lista de dentro sigue haciendo su propio scroll. */
export function AnnotationsSheet({ onClose }: { onClose: () => void }) {
  const [offset, setOffset] = useState(0)
  const [dragging, setDragging] = useState(false)
  const drag = useRef<{ y: number; at: number } | null>(null)

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    drag.current = { y: event.clientY, at: Date.now() }
    setDragging(true)
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return
    setOffset(Math.max(0, event.clientY - drag.current.y))
  }

  const onPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const start = drag.current
    drag.current = null
    setDragging(false)
    if (!start) return
    const travelled = event.clientY - start.y
    const speed = travelled / Math.max(1, Date.now() - start.at)
    if (travelled > DISMISS || speed > FLICK) onClose()
    else setOffset(0)
  }

  return (
    <div className="fixed inset-0 z-40">
      <button
        type="button"
        aria-label="Cerrar las anotaciones"
        onClick={onClose}
        className="absolute inset-0 animate-fade-in bg-black/35"
      />
      <div
        data-annotations-ui
        role="dialog"
        aria-label="Anotaciones"
        style={{ transform: `translateY(${offset}px)` }}
        className={`absolute inset-x-0 bottom-0 flex max-h-[72%] flex-col rounded-t-sheet bg-panel shadow-sheet ${
          dragging ? '' : 'animate-fade-up transition-transform duration-200 ease-out'
        }`}
      >
        <div
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          className="grid shrink-0 cursor-grab touch-none place-items-center pt-3 pb-1 active:cursor-grabbing"
        >
          <span aria-hidden className="h-1 w-[38px] rounded-full bg-line" />
        </div>
        <div className="flex min-h-0 flex-1 flex-col pb-[env(safe-area-inset-bottom)]">
          <Annotations />
          <SignHelp />
        </div>
      </div>
    </div>
  )
}
