import { useEffect, useRef } from 'react'
import { useCursorPrefs } from '../../store/cursor'
import { type CursorShape, cursorDataUri, cursorSvg, hotspotPx } from './cursorArt'

/** «Localizar»: cuánto crece el puntero y cuánto tarda en volver. */
const BOOST = 2.4
const BOOST_MS = 650
/** Una sacudida son cuatro cambios de dirección en medio segundo, con pasos
 *  de al menos 6 px: menos que eso es temblor de mano, no una búsqueda. */
const SHAKE_FLIPS = 4
const SHAKE_WINDOW = 500
const SHAKE_STEP = 6
const SHAKE_COOLDOWN = 1200

/** Lo que el navegador no sabe hacer con `cursor:`: el halo, los aros de
 *  «localizar» y el puntero invertido. Una capa fija por encima de todo el
 *  lector que nunca recibe eventos. */
export function PointerFx() {
  const halo = useRef<HTMLDivElement>(null)
  const ghost = useRef<HTMLDivElement>(null)
  const rings = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let pos: { x: number; y: number } | null = null
    let shape: CursorShape = 'arrow'
    let drawn = ''
    let frame = 0
    let boostTimer = 0
    let lastLocate = 0
    let ctrlArmed = false
    const trail: Array<{ x: number; t: number }> = []

    const paint = () => {
      frame = 0
      const prefs = useCursorPrefs.getState()
      const show = pos !== null

      const h = halo.current
      if (h) {
        h.style.display = show && prefs.halo ? 'block' : 'none'
        if (pos) h.style.transform = `translate(${pos.x}px, ${pos.y}px)`
      }

      const r = rings.current
      if (r && pos) r.style.transform = `translate(${pos.x}px, ${pos.y}px)`

      const g = ghost.current
      if (g) {
        const on = show && prefs.pointer === 'invert'
        g.style.display = on ? 'block' : 'none'
        if (on && pos) {
          const scale = prefs.size * prefs.boost
          const key = `${shape}:${scale}`
          if (key !== drawn) {
            drawn = key
            g.style.backgroundImage = `url("${cursorDataUri(cursorSvg(shape, 'invert', scale))}")`
            const px = Math.min(128, Math.round(24 * scale))
            g.style.width = g.style.height = `${px}px`
          }
          const hot = hotspotPx(shape, scale)
          g.style.transform = `translate(${pos.x - hot.x}px, ${pos.y - hot.y}px)`
        }
      }
    }

    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(paint)
    }

    const locate = () => {
      const now = performance.now()
      lastLocate = now
      const r = rings.current
      if (r && pos) {
        r.classList.remove('pointer-rings--on')
        void r.offsetWidth
        r.classList.add('pointer-rings--on')
      }
      const store = useCursorPrefs.getState()
      store.setBoost(BOOST)
      window.clearTimeout(boostTimer)
      boostTimer = window.setTimeout(() => useCursorPrefs.getState().setBoost(1), BOOST_MS)
      schedule()
    }

    const shaken = (x: number, t: number): boolean => {
      trail.push({ x, t })
      while (trail.length && t - trail[0]!.t > SHAKE_WINDOW) trail.shift()
      let flips = 0
      let dir = 0
      for (let i = 1; i < trail.length; i++) {
        const dx = trail[i]!.x - trail[i - 1]!.x
        if (Math.abs(dx) < SHAKE_STEP) continue
        const d = Math.sign(dx)
        if (dir && d !== dir) flips++
        dir = d
      }
      return flips >= SHAKE_FLIPS && t - lastLocate > SHAKE_COOLDOWN
    }

    const onMove = (event: PointerEvent) => {
      if (event.pointerType === 'touch') {
        pos = null
        schedule()
        return
      }
      pos = { x: event.clientX, y: event.clientY }
      const target = event.target as Element | null
      shape = target?.closest?.('.pdf-page.cursor-text') ? 'text' : 'arrow'
      if (useCursorPrefs.getState().locate && shaken(event.clientX, event.timeStamp)) {
        trail.length = 0
        locate()
      }
      schedule()
    }

    const onDown = (event: PointerEvent) => {
      if (event.pointerType === 'touch' || !useCursorPrefs.getState().halo) return
      const h = halo.current
      if (!h) return
      h.classList.remove('pointer-halo--click')
      void h.offsetWidth
      h.classList.add('pointer-halo--click')
    }

    const onOut = (event: PointerEvent) => {
      // Solo al salir de la ventana: `relatedTarget` nulo.
      if (event.relatedTarget === null) {
        pos = null
        schedule()
      }
    }

    // Ctrl suelto y solo, como en Windows: Ctrl+F no cuenta.
    const onKeyDown = (event: KeyboardEvent) => {
      ctrlArmed = event.key === 'Control' && !event.repeat
    }
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === 'Control' && ctrlArmed && useCursorPrefs.getState().locate && pos) locate()
      ctrlArmed = false
    }

    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('pointerdown', onDown)
    document.addEventListener('pointerout', onOut)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    const unsubscribe = useCursorPrefs.subscribe(schedule)

    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerdown', onDown)
      document.removeEventListener('pointerout', onOut)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      unsubscribe()
      window.cancelAnimationFrame(frame)
      window.clearTimeout(boostTimer)
      useCursorPrefs.getState().setBoost(1)
    }
  }, [])

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-[100] overflow-hidden">
      <div ref={halo} className="pointer-halo" style={{ display: 'none' }} />
      <div ref={rings} className="pointer-rings">
        <span />
        <span />
      </div>
      <div ref={ghost} className="pointer-ghost" style={{ display: 'none' }} />
    </div>
  )
}
