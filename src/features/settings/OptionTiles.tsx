import { CheckIcon } from '../../components/icons'
import type { LayoutPref } from '../reader/layout'
import type { PalettePref, ThemeMode, ThemePref } from '../../store/theme'

interface Option<T extends string> {
  value: T
  label: string
}

interface TilesProps<T extends string> {
  value: T
  onChange: (value: T) => void
  options: ReadonlyArray<Option<T>>
  label: string
}

/** Cada opción es un botón `radio` de verdad: en escritorio se ve la
 *  miniatura y en móvil la misma opción es una fila con palomita, pero para
 *  un lector de pantalla —y para las pruebas— son el mismo control. */
const radio = (active: boolean) =>
  `relative flex flex-col gap-2.5 rounded-panel text-left transition-shadow duration-150 ease-out ${
    active ? '' : 'opacity-95 hover:opacity-100'
  }`

/** Los mismos valores que el CSS, repetidos aquí porque la miniatura tiene
 *  que pintar una paleta que no es la que está puesta. Es la única copia. */
const SKIN = {
  papel: {
    light: { shell: '#f0ede7', page: '#ffffff', strong: '#c8c3b8', faint: '#e4e0d7' },
    dark: { shell: '#1b1a18', page: '#2c2a27', strong: '#8a857b', faint: '#3a3733' },
  },
  nieve: {
    light: { shell: '#fafafa', page: '#ffffff', strong: '#c7c7cc', faint: '#e5e5ea' },
    dark: { shell: '#1c1c1e', page: '#2c2c2e', strong: '#8e8e93', faint: '#3a3a3c' },
  },
} as const

/** El gris de en medio de «Sistema»: ni el claro ni el oscuro, para que se vea
 *  que la decide la pantalla. */
const SYSTEM_SKIN = {
  papel: { shell: '#57534b', page: '#8a857b', strong: '#e4e0d7', faint: '#c8c3b8' },
  nieve: { shell: '#55555a', page: '#8e8e93', strong: '#e5e5ea', faint: '#c7c7cc' },
} as const

interface Skin {
  shell: string
  page: string
  strong: string
  faint: string
}

/** Vista en miniatura de la app con el tema puesto. Se elige mirando, que es
 *  como se elige un tema; una etiqueta que ponga «Oscuro» no enseña nada. */
function ThemePreview({ skin }: { skin: Skin }) {
  return (
    <span className="flex h-[104px] overflow-hidden rounded-panel" style={{ background: skin.shell }}>
      <span className="flex w-[34%] flex-col gap-1.5 p-2.5">
        <span className="h-1.5 w-[70%] rounded-full" style={{ background: skin.strong }} />
        <span className="h-1 rounded-full" style={{ background: skin.faint }} />
        <span className="h-1 w-[80%] rounded-full" style={{ background: skin.faint }} />
      </span>
      <span
        className="m-2 ml-0 flex flex-1 flex-col gap-1.5 rounded-tip p-2.5"
        style={{ background: skin.page }}
      >
        <span className="h-1.5 w-[60%] rounded-full" style={{ background: skin.strong }} />
        <span className="h-1 rounded-full" style={{ background: skin.faint }} />
        <span className="h-1 w-[72%] rounded-full bg-hl-1" />
        <span className="h-1 w-[46%] rounded-full bg-accent" />
      </span>
    </span>
  )
}

export function ThemeTiles({
  value,
  onChange,
  options,
  label,
  palette,
}: TilesProps<ThemePref> & { palette: PalettePref }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-3 gap-3.5">
      {options.map((option) => {
        const active = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={option.label}
            onClick={() => onChange(option.value)}
            className={radio(active)}
          >
            <span
              className={`rounded-panel ${
                active ? 'ring-[2.5px] ring-accent' : 'ring-1 ring-hairline ring-inset'
              }`}
            >
              <ThemePreview
                skin={
                  option.value === 'system'
                    ? SYSTEM_SKIN[palette]
                    : SKIN[palette][option.value]
                }
              />
            </span>
            <span className="flex items-center gap-2">
              <span
                className={`grid size-[15px] place-items-center rounded-full ${
                  active ? 'bg-accent' : 'ring-[1.5px] ring-inset ring-outline'
                }`}
              >
                {active ? <span className="size-1.5 rounded-full bg-white" /> : null}
              </span>
              <span className={`text-label ${active ? 'font-semibold' : 'font-medium text-ink-2'}`}>
                {option.label}
              </span>
            </span>
          </button>
        )
      })}
    </div>
  )
}

export function PaletteTiles({
  value,
  onChange,
  options,
  label,
  mode,
}: Omit<TilesProps<PalettePref>, 'options'> & {
  options: ReadonlyArray<Option<PalettePref> & { hint: string }>
  mode: ThemeMode
}) {
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-2 gap-3.5 sm:grid-cols-3">
      {options.map((option) => {
        const active = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={option.label}
            onClick={() => onChange(option.value)}
            className={radio(active)}
          >
            <span
              className={`rounded-panel ${
                active ? 'ring-[2.5px] ring-accent' : 'ring-1 ring-hairline ring-inset'
              }`}
            >
              <ThemePreview skin={SKIN[option.value][mode]} />
            </span>
            <span className="flex flex-col gap-1">
              <span className="flex items-center gap-2">
                <span
                  className={`grid size-[15px] place-items-center rounded-full ${
                    active ? 'bg-accent' : 'ring-[1.5px] ring-inset ring-outline'
                  }`}
                >
                  {active ? <span className="size-1.5 rounded-full bg-white" /> : null}
                </span>
                <span
                  className={`text-label ${active ? 'font-semibold' : 'font-medium text-ink-2'}`}
                >
                  {option.label}
                </span>
              </span>
              <span className="pl-[23px] text-meta leading-[1.45] text-ink-3">{option.hint}</span>
            </span>
          </button>
        )
      })}
    </div>
  )
}

/** Diagrama de cómo cae el papel en cada modo: una hoja, dos, una y media que
 *  sigue hacia abajo, o la siguiente asomando por el lado. */
function LayoutGlyph({ pref }: { pref: LayoutPref }) {
  const sheet = 'rounded-[2px] bg-inset border border-line'
  return (
    <span className="flex h-[52px] items-end justify-center gap-1 pb-1.5">
      {pref === 'book' ? <span className={`h-10 w-[26px] ${sheet}`} /> : null}
      <span
        className={`h-10 w-[26px] ${
          // «Auto» es la que decida la pantalla: hoja de contorno discontinuo.
          pref === 'auto' ? 'rounded-[2px] border border-dashed border-outline' : sheet
        }`}
      />
      {pref === 'flow' ? (
        <span className={`-ml-[26px] h-3 w-[26px] translate-y-[18px] ${sheet}`} />
      ) : null}
      {pref === 'swipe' ? <span className={`h-10 w-2 opacity-50 ${sheet}`} /> : null}
    </span>
  )
}

export function LayoutTiles({ value, onChange, options, label }: TilesProps<LayoutPref>) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="grid grid-cols-3 gap-2.5 sm:grid-cols-5"
    >
      {options.map((option) => {
        const active = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={option.label}
            onClick={() => onChange(option.value)}
            className={`relative flex flex-col items-center gap-2 rounded-panel bg-panel px-2 pt-3 pb-2.5 transition-shadow duration-150 ease-out ${
              active ? 'ring-2 ring-accent' : 'ring-1 ring-hairline ring-inset hover:ring-outline'
            }`}
          >
            <LayoutGlyph pref={option.value} />
            <span
              className={`text-meta ${active ? 'font-semibold text-ink' : 'font-medium text-ink-3'}`}
            >
              {option.label}
            </span>
          </button>
        )
      })}
    </div>
  )
}

/** La misma elección en una lista de filas de 52 px: lo que cabe y se toca
 *  bien en un teléfono. */
export function OptionList<T extends string>({
  value,
  onChange,
  options,
  label,
}: TilesProps<T>) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="flex flex-col overflow-hidden rounded-panel bg-panel ring-1 ring-hairline ring-inset"
    >
      {options.map((option) => {
        const active = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={option.label}
            onClick={() => onChange(option.value)}
            className="flex h-[52px] items-center gap-3 border-b border-hairline px-4 text-left last:border-b-0"
          >
            <span className={`flex-1 text-lead ${active ? 'font-semibold' : 'font-medium'}`}>
              {option.label}
            </span>
            {active ? <CheckIcon className="size-[18px] text-accent" /> : null}
          </button>
        )
      })}
    </div>
  )
}
