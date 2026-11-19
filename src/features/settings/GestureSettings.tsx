import { Segmented } from '../../components/Segmented'
import { actionOf, isTrained, SIGN_CREDIT, SIGN_LABELS, signImage } from '../../lib/gestures/signs'
import { type AutoOff, AUTO_OFF_OPTIONS, SPEED_MAX, SPEED_MIN, useGestures } from '../../store/gestures'
import { Slider, SwitchRow } from './CursorSettings'

/** «Leer con señas», dentro de Apariencia. Se encienden desde el lector
 *  —botón de la mano o `G`—; aquí se afinan y se vuelven a grabar. */
export function GestureSettings() {
  const speed = useGestures((s) => s.speed)
  const preview = useGestures((s) => s.preview)
  const autoOff = useGestures((s) => s.autoOff)
  const snapshots = useGestures((s) => s.snapshots)
  const trained = useGestures((s) => isTrained(s.samples))
  const setPrefs = useGestures((s) => s.setPrefs)
  const openOnboarding = useGestures((s) => s.openOnboarding)

  return (
    <section className="flex flex-col gap-2.5">
      <h2 className="eyebrow">Leer con señas</h2>
      <p className="text-meta leading-[1.55] text-ink-3">
        Letras del alfabeto LSEC que hacen lo mismo que en nvim. V entra al modo visual: W y B
        eligen palabras, J y K renglones, M resalta. Se encienden con el botón de la mano o la
        tecla G. La cámara se procesa en este dispositivo.
      </p>

      <div className="grid grid-cols-4 gap-2">
        {SIGN_LABELS.map((l) => (
          <div key={l} className="flex flex-col items-center gap-1.5 rounded-panel bg-panel p-2 ring-1 ring-hairline ring-inset">
            <span className="relative block size-14 rounded-[10px] bg-white ring-1 ring-black/5">
              <img src={signImage(l)} alt={`Seña de la letra ${l.toUpperCase()} en LSEC`} className="size-full object-contain p-1" />
              <span className="absolute top-0.5 left-0.5 grid size-4.5 place-items-center rounded-full bg-accent text-[10px] font-strong text-white">
                {l.toUpperCase()}
              </span>
              {snapshots[l] ? (
                <img src={snapshots[l]} alt="" title="Tu seña" className="absolute -right-1.5 -bottom-1.5 size-6 rounded-full object-cover ring-2 ring-panel" />
              ) : null}
            </span>
            <span className="text-center text-meta leading-tight text-ink-3">
              {actionOf(l, false) ?? `${actionOf(l, true)} (visual)`}
            </span>
          </div>
        ))}
      </div>

      <div className="flex gap-2">
        {trained ? (
          <button
            type="button"
            onClick={() => openOnboarding('practice')}
            className="h-9 flex-1 rounded-btn bg-accent-soft text-label font-semibold text-accent-ink transition-colors duration-150 hover:bg-fill-hover"
          >
            Probar las señas
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => openOnboarding()}
          className="h-9 flex-1 rounded-btn bg-fill text-label font-semibold text-ink-2 transition-colors duration-150 hover:bg-fill-hover"
        >
          {trained ? 'Volver a grabar' : 'Grabar las señas'}
        </button>
      </div>

      <Slider
        id="gesture-speed"
        label="Paso de J y K"
        value={speed}
        min={SPEED_MIN}
        max={SPEED_MAX}
        step={0.1}
        format={(v) => `${v.toFixed(1)}×`}
        onChange={(v) => setPrefs({ speed: v })}
      />

      <div className="flex flex-col overflow-hidden rounded-panel bg-panel ring-1 ring-hairline ring-inset">
        <SwitchRow
          label="Ver la cámara"
          hint="Una miniatura en el indicador, para encuadrar la mano."
          checked={preview}
          onChange={(v) => setPrefs({ preview: v })}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="text-label font-medium">Apagar sin uso tras</span>
        <Segmented
          fill
          value={`${autoOff}` as `${AutoOff}`}
          onChange={(v) => setPrefs({ autoOff: Number(v) as AutoOff })}
          options={AUTO_OFF_OPTIONS}
          label="Apagar las señas sin uso"
        />
      </div>
      <p className="text-[10px] text-ink-4">{SIGN_CREDIT}</p>
    </section>
  )
}
