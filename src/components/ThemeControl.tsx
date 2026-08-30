import { useEffect, useRef, useState } from 'react'
import { THEME_OPTIONS, useTheme } from '../store/theme'
import { ContrastIcon } from './icons'
import { Segmented } from './Segmented'
import { Tooltip } from './Tooltip'

/** `large` sube el botón a 44 px: es el mínimo que se puede tocar cómodamente
 *  y en móvil vive en una barra pensada para el pulgar.
 *
 *  `placement` dice hacia dónde abrir: al pie de la barra lateral no queda
 *  sitio debajo y el panel se saldría de la pantalla. */
export function ThemeControl({
  large = false,
  placement = 'bottom',
}: {
  large?: boolean
  placement?: 'bottom' | 'top'
}) {
  const pref = useTheme((s) => s.pref)
  const setPref = useTheme((s) => s.setPref)
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  return (
    <div ref={root} className="relative">
      <Tooltip label="Apariencia">
        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-label="Apariencia"
          onClick={() => setOpen((v) => !v)}
          className={`grid ${large ? 'size-11' : 'size-[30px]'} place-items-center rounded-btn transition-colors duration-150 ease-out ${
            open
              ? 'bg-accent-soft text-accent-ink'
              : large
                ? 'text-ink-2'
                : 'bg-fill text-ink-2 hover:bg-fill-hover'
          }`}
        >
          <ContrastIcon className="size-[17px]" />
        </button>
      </Tooltip>

      {open ? (
        <div
          role="dialog"
          aria-label="Apariencia"
          className={`absolute right-0 z-40 w-[236px] animate-pop rounded-panel bg-panel p-3 shadow-popover ${
            placement === 'top'
              ? 'bottom-[calc(100%+8px)] origin-bottom-right'
              : 'top-[calc(100%+8px)] origin-top-right'
          }`}
        >
          <p className="mb-2.5 eyebrow">Tema</p>
          <Segmented value={pref} onChange={setPref} options={THEME_OPTIONS} fill label="Tema" />
        </div>
      ) : null}
    </div>
  )
}
