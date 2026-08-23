import type { ReactNode } from 'react'

interface TooltipProps {
  label: string
  /** Atajo de teclado, en gris dentro del propio tooltip. */
  keys?: string
  children: ReactNode
}

/** Tooltip macOS: aparece con retardo, se va al instante. Sin JS: el retardo
 *  vive en transition-delay, así no hay timers que limpiar. */
export function Tooltip({ label, keys, children }: TooltipProps) {
  return (
    <span className="group/tip relative inline-flex">
      {children}
      <span
        role="tooltip"
        className="pointer-events-none absolute top-[calc(100%+8px)] left-1/2 z-50 flex -translate-x-1/2 items-center gap-1.5 rounded-tip bg-tooltip px-2 py-[5px] text-eyebrow whitespace-nowrap text-tooltip-fg opacity-0 shadow-tooltip transition-opacity duration-150 ease-out group-hover/tip:opacity-100 group-hover/tip:[transition-delay:450ms] group-has-[:focus-visible]/tip:opacity-100"
      >
        {label}
        {keys ? <span className="text-tooltip-key">{keys}</span> : null}
      </span>
    </span>
  )
}
