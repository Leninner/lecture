interface SegmentedProps<T extends string> {
  value: T
  onChange: (value: T) => void
  options: ReadonlyArray<{ value: T; label: string }>
  /** Reparte el ancho entre las opciones (paneles) en vez de ceñirse (toolbar). */
  fill?: boolean
  label: string
}

/** Píldora segmentada tipo macOS: fondo hundido, pastilla elevada en la activa. */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  fill = false,
  label,
}: SegmentedProps<T>) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={`flex gap-0.5 rounded-seg bg-fill p-[3px] ${fill ? 'w-full' : ''}`}
    >
      {options.map((option) => {
        const active = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(option.value)}
            className={`rounded-ctl px-3 py-[5px] text-meta transition-colors duration-150 ease-out ${
              fill ? 'flex-1 text-center' : ''
            } ${
              active
                ? 'bg-raised font-semibold text-ink shadow-[0_1px_2px_rgb(0_0_0/0.10)]'
                : 'font-medium text-ink-3 hover:text-ink-2'
            }`}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
