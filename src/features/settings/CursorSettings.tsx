import { Segmented } from '../../components/Segmented'
import {
  AID_OPTIONS,
  type FocusLines,
  FOCUS_OPTIONS,
  POINTER_OPTIONS,
  RADIUS_MAX,
  RADIUS_MIN,
  RULER_OPTIONS,
  SIZE_MAX,
  SIZE_MIN,
  useCursorPrefs,
} from '../../store/cursor'
import { cursorDataUri, cursorPx, cursorSvg } from '../reader/cursorArt'
import { OptionList } from './OptionTiles'

const Group = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="flex flex-col gap-2.5">
    <h2 className="eyebrow">{title}</h2>
    {children}
  </section>
)

/** Fila de interruptor, con el mismo aire que las filas de «Acerca de». */
export function SwitchRow({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string
  /** Se queda como tooltip: la fila solo enseña el nombre. */
  hint?: string
  checked: boolean
  onChange: (value: boolean) => void
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      title={hint}
      onClick={() => onChange(!checked)}
      className="flex items-center gap-3 border-b border-hairline px-3.5 py-3 text-left last:border-b-0"
    >
      <span className="flex-1 text-label font-medium">{label}</span>
      <span
        aria-hidden
        className={`relative h-[22px] w-9 shrink-0 rounded-full transition-colors duration-150 ease-out ${
          checked ? 'bg-accent' : 'bg-track'
        }`}
      >
        <span
          className={`absolute top-[3px] left-[3px] size-4 rounded-full bg-white shadow-[0_1px_2px_rgb(0_0_0/0.25)] transition-transform duration-150 ease-out ${
            checked ? 'translate-x-3.5' : ''
          }`}
        />
      </span>
    </button>
  )
}

/** Deslizador con pista propia: la nativa sale negra en claro y no enseña
 *  cuánto llevas. `ends` nombra los dos extremos —un porcentaje suelto no dice
 *  hacia dónde es «más»— y `defaultValue` da una vuelta atrás de un clic. */
export function Slider({
  id,
  label,
  value,
  min,
  max,
  step,
  format,
  disabled,
  ends,
  defaultValue,
  onChange,
}: {
  id: string
  label: string
  value: number
  min: number
  max: number
  step: number
  format: (value: number) => string
  disabled?: boolean
  ends?: readonly [React.ReactNode, React.ReactNode]
  defaultValue?: number
  onChange: (value: number) => void
}) {
  const fill = max > min ? (value - min) / (max - min) : 0
  const moved =
    !disabled && defaultValue !== undefined && Math.abs(value - defaultValue) > step / 2
  return (
    <div className={`flex flex-col gap-1.5 ${disabled ? 'opacity-45' : ''}`}>
      <div className="flex items-baseline gap-2.5 text-label font-medium">
        <label htmlFor={id} className="flex-1">
          {label}
        </label>
        {moved ? (
          <button
            type="button"
            onClick={() => onChange(defaultValue)}
            className="text-meta font-medium text-accent-ink hover:underline"
          >
            Restablecer
          </button>
        ) : null}
        <output htmlFor={id} className="tnum text-meta text-ink-3">
          {format(value)}
        </output>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(Number(event.target.value))}
        className="range"
        style={{ '--range-fill': fill } as React.CSSProperties}
      />
      {ends ? (
        <div aria-hidden className="flex items-end justify-between text-meta text-ink-4">
          <span>{ends[0]}</span>
          <span>{ends[1]}</span>
        </div>
      ) : null}
    </div>
  )
}

/** Vista previa del puntero tal cual saldrá en el lector: la flecha y la I de
 *  texto sobre un trozo de papel. Se elige mirando, como el tema. */
function PointerPreview() {
  const pointer = useCursorPrefs((s) => s.pointer)
  const size = useCursorPrefs((s) => s.size)
  const skin = pointer === 'system' ? 'classic' : pointer
  const scale = pointer === 'system' ? 1 : size
  const px = cursorPx(scale)
  const img = (shape: 'arrow' | 'text') => (
    <img
      alt=""
      width={px}
      height={px}
      src={cursorDataUri(cursorSvg(shape, skin, scale))}
      className={pointer === 'invert' ? 'mix-blend-difference' : ''}
    />
  )
  return (
    <div
      aria-hidden
      className="flex h-[112px] items-center justify-center gap-6 rounded-panel bg-paper ring-1 ring-hairline ring-inset"
    >
      <span className="flex items-center gap-1 font-read text-[17px] text-ink-2">
        En un lugar {img('text')} de la Mancha
      </span>
      {img('arrow')}
    </div>
  )
}

/** Grupo «Puntero». En pantallas táctiles no hay puntero que configurar,
 *  así que Ajustes no lo enseña. */
export function PointerSettings({ tablet }: { tablet: boolean }) {
  const prefs = useCursorPrefs()
  const set = prefs.setPrefs

  return (
        <Group title="Puntero">
          {tablet ? (
            <Segmented
              value={prefs.pointer}
              onChange={(pointer) => set({ pointer })}
              options={POINTER_OPTIONS}
              label="Puntero"
              fill
            />
          ) : (
            <OptionList
              value={prefs.pointer}
              onChange={(pointer) => set({ pointer })}
              options={POINTER_OPTIONS}
              label="Puntero"
            />
          )}
          <PointerPreview />
          <Slider
            id="cursor-size"
            label="Tamaño"
            value={prefs.size}
            min={SIZE_MIN}
            max={SIZE_MAX}
            step={0.25}
            format={(v) => `${v}×`}
            defaultValue={1}
            disabled={prefs.pointer === 'system'}
            onChange={(size) => set({ size })}
          />
          <div className="flex flex-col overflow-hidden rounded-panel bg-panel ring-1 ring-hairline ring-inset">
            <SwitchRow
              label="Halo"
              hint="Un aro que sigue al puntero y marca cada clic."
              checked={prefs.halo}
              onChange={(halo) => set({ halo })}
            />
            <SwitchRow
              label="Localizar"
              hint="Sacude el ratón o pulsa y suelta Ctrl para encontrarlo."
              checked={prefs.locate}
              onChange={(locate) => set({ locate })}
            />
          </div>
        </Group>
  )
}

/** «Ayuda de lectura», en Preferencias. */
export function ReadingAidSettings({ tablet }: { tablet: boolean }) {
  const prefs = useCursorPrefs()
  const set = prefs.setPrefs

  return (
      <Group title="Ayuda de lectura">
        {tablet ? (
          <Segmented
            value={prefs.aid}
            onChange={(aid) => set({ aid })}
            options={AID_OPTIONS}
            label="Ayuda de lectura"
            fill
          />
        ) : (
          <OptionList
            value={prefs.aid}
            onChange={(aid) => set({ aid })}
            options={AID_OPTIONS}
            label="Ayuda de lectura"
          />
        )}

        {prefs.aid === 'ruler' ? (
          <Segmented
            value={prefs.rulerStyle}
            onChange={(rulerStyle) => set({ rulerStyle })}
            options={RULER_OPTIONS}
            label="Estilo de la regla"
            fill
          />
        ) : null}
        {prefs.aid === 'focus' ? (
          <Segmented
            value={`${prefs.focusLines}` as `${FocusLines}`}
            onChange={(lines) => set({ focusLines: Number(lines) as FocusLines })}
            options={FOCUS_OPTIONS}
            label="Renglones a la vista"
            fill
          />
        ) : null}
        {prefs.aid === 'lantern' ? (
          <Slider
            id="lantern-radius"
            label="Radio"
            value={prefs.lanternRadius}
            min={RADIUS_MIN}
            max={RADIUS_MAX}
            step={10}
            format={(v) => `${v} px`}
            onChange={(lanternRadius) => set({ lanternRadius })}
          />
        ) : null}

        <div className="flex flex-col overflow-hidden rounded-panel bg-panel ring-1 ring-hairline ring-inset">
          <SwitchRow
            label="Marca de avance"
            hint="Al pasar pantalla, señala un momento el renglón por el que ibas."
            checked={prefs.advanceMark}
            onChange={(advanceMark) => set({ advanceMark })}
          />
        </div>
      </Group>
  )
}
