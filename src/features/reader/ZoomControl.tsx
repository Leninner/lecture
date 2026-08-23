import { MinusIcon, PlusIcon } from '../../components/icons'
import { formatPercent } from '../../lib/format'
import { useReader } from '../../store/reader'

/** Menos · porcentaje · más, en la píldora hundida del design. */
export function ZoomControl() {
  const scale = useReader((s) => s.scale)
  const zoomBy = useReader((s) => s.zoomBy)

  return (
    <div className="flex items-center gap-0.5 rounded-seg bg-fill p-[3px]">
      <button
        type="button"
        aria-label="Alejar"
        onClick={() => zoomBy(-1)}
        className="grid h-6 w-[26px] place-items-center rounded-ctl text-ink-2 transition-colors duration-150 ease-out hover:bg-fill-hover"
      >
        <MinusIcon className="size-3.5" />
      </button>
      <span className="tnum w-[46px] text-center text-meta font-semibold text-ink-2">
        {formatPercent(scale)}
      </span>
      <button
        type="button"
        aria-label="Acercar"
        onClick={() => zoomBy(1)}
        className="grid h-6 w-[26px] place-items-center rounded-ctl text-ink-2 transition-colors duration-150 ease-out hover:bg-fill-hover"
      >
        <PlusIcon className="size-3.5" />
      </button>
    </div>
  )
}
