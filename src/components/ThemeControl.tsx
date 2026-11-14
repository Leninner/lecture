import { useEffect, useRef, useState } from 'react'
import { DIM_MAX, useNight, WARMTH_MAX, WARMTH_MIN } from '../store/nightLight'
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
  const warm = useNight((s) => s.warm)
  const warmth = useNight((s) => s.warmth)
  const dim = useNight((s) => s.dim)
  const setNight = useNight((s) => s.setNight)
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

          <div className="mt-3.5 flex flex-col gap-3 border-t border-hairline pt-3">
            <button
              type="button"
              role="switch"
              aria-checked={warm}
              onClick={() => setNight({ warm: !warm })}
              className="flex w-full items-center justify-between gap-3 text-left"
            >
              <span className="eyebrow">Tono cálido</span>
              <span
                aria-hidden
                className={`relative h-[22px] w-9 shrink-0 rounded-full transition-colors duration-150 ease-out ${
                  warm ? 'bg-accent' : 'bg-track'
                }`}
              >
                <span
                  className={`absolute top-[3px] left-[3px] size-4 rounded-full bg-white shadow-[0_1px_2px_rgb(0_0_0/0.25)] transition-transform duration-150 ease-out ${
                    warm ? 'translate-x-3.5' : ''
                  }`}
                />
              </span>
            </button>
            {warm ? (
              <RangeRow
                label="Intensidad"
                value={warmth}
                min={WARMTH_MIN}
                max={WARMTH_MAX}
                onChange={(value) => setNight({ warmth: value })}
              />
            ) : null}
            <RangeRow
              label="Atenuar"
              value={dim}
              min={0}
              max={DIM_MAX}
              onChange={(value) => setNight({ dim: value })}
            />
          </div>
        </div>
      ) : null}
    </div>
  )
}

function RangeRow({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  onChange: (value: number) => void
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="flex items-center justify-between text-meta text-ink-3">
        {label}
        <span className="tnum">{value === 0 ? 'No' : `${Math.round(value * 100)}%`}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={0.05}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="w-full accent-accent"
      />
    </label>
  )
}
