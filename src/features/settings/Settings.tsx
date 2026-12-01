import { useEffect, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  BooksIcon,
  ChevronRightIcon,
  CloseIcon,
  ContrastIcon,
} from '../../components/icons'
import { COARSE, useMediaQuery } from '../../components/useMediaQuery'
import {
  annotationCounts,
  listAllAnnotations,
  listCollections,
  listDocuments,
  membershipsByDoc,
  softDeleteDocument,
} from '../../lib/db'
import { readStorageStatus, type StorageStatus } from '../../lib/storage'
import { type LangCode, LANGUAGES } from '../../lib/translate'
import { LAYOUT_OPTIONS, useLayoutPref } from '../../store/layout'
import { useRoute } from '../../store/route'
import { DIM_MAX, useNight, WARMTH_DEFAULT, WARMTH_MAX, WARMTH_MIN } from '../../store/nightLight'
import { PALETTE_OPTIONS, THEME_OPTIONS, useTheme } from '../../store/theme'
import {
  TEXT_SIZE_DEFAULT,
  TEXT_SIZE_MAX,
  TEXT_SIZE_MIN,
  TEXT_SIZE_STEP,
  useTextSize,
} from '../../store/textSize'
import { useTranslationPrefs } from '../../store/translation'
import { BackupPanel } from './BackupPanel'
import { CollectionsPanel } from './CollectionsPanel'
import { PointerSettings, ReadingAidSettings, Slider, SwitchRow } from './CursorSettings'
import { DocumentList } from './DocumentList'
import { GestureSettings } from './GestureSettings'
import { LayoutTiles, OptionList, PaletteTiles, ThemeTiles } from './OptionTiles'
import { StorageCard } from './StorageCard'
import { DeleteDialog } from '../library/DeleteDialog'

const SHELF = '(min-width: 1024px)'
const TABLET = '(min-width: 640px)'

/** Dos secciones y no más: cómo se lee, y qué hay guardado. Con el contenido
 *  repartido en columnas cabe todo sin trocearlo en ocho apartados de un grupo. */
type PaneId = 'preferencias' | 'biblioteca'

const PANES: ReadonlyArray<{
  id: PaneId
  label: string
  Icon: typeof BooksIcon
}> = [
  {
    id: 'preferencias',
    label: 'Preferencias',
    Icon: ContrastIcon,
  },
  {
    id: 'biblioteca',
    label: 'Biblioteca',
    Icon: BooksIcon,
  },
]

const Group = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="flex flex-col gap-2.5">
    <h4 className="eyebrow">{title}</h4>
    {children}
  </section>
)

/** Un capítulo es una columna con nombre: agrupa lo que se decide junto y le
 *  da a la página tres cosas que leer en vez de nueve grupos del mismo peso.
 *  Dentro, los grupos van holgados entre sí y apretados por dentro. */
const Chapter = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="flex min-w-0 flex-col gap-8">
    <h3 className="-mb-2 border-b border-hairline pb-3 text-title font-semibold">{title}</h3>
    {children}
  </section>
)

/** Dieciséis idiomas no caben en una píldora segmentada: aquí el `<select>`
 *  del sistema es mejor control, y en móvil sale la rueda nativa. */
const LanguageSelect = ({
  value,
  onChange,
  label,
}: {
  value: LangCode
  onChange: (value: LangCode) => void
  label: string
}) => (
  <select
    value={value}
    aria-label={label}
    onChange={(event) => onChange(event.target.value as LangCode)}
    className="min-w-0 flex-1 rounded-ctl bg-fill px-2.5 py-[9px] text-label font-medium text-ink transition-colors duration-150 ease-out hover:bg-fill-hover"
  >
    {LANGUAGES.map((language) => (
      <option key={language.code} value={language.code}>
        {language.label}
      </option>
    ))}
  </select>
)

/** Pantalla 06. Es una ruta y no un modal: en móvil ocupa la pantalla entera y
 *  el atrás del navegador tiene que cerrarla de verdad.
 *
 *  Tres formas para tres tamaños, no una columna de móvil estirada: raíl de
 *  secciones en escritorio, pestañas en tablet, e índice con detalle en el
 *  teléfono. */
export function Settings() {
  const back = useRoute((s) => s.back)
  const shelf = useMediaQuery(SHELF)
  const tablet = useMediaQuery(TABLET)
  const coarse = useMediaQuery(COARSE)

  const pref = useTheme((s) => s.pref)
  const setPref = useTheme((s) => s.setPref)
  const mode = useTheme((s) => s.mode)
  const palette = useTheme((s) => s.palette)
  const setPalette = useTheme((s) => s.setPalette)
  const warm = useNight((s) => s.warm)
  const warmth = useNight((s) => s.warmth)
  const dim = useNight((s) => s.dim)
  const setNight = useNight((s) => s.setNight)
  const layout = useLayoutPref((s) => s.pref)
  const setLayout = useLayoutPref((s) => s.setPref)
  const textSize = useTextSize((s) => s.size)
  const setTextSize = useTextSize((s) => s.setSize)
  const from = useTranslationPrefs((s) => s.from)
  const to = useTranslationPrefs((s) => s.to)
  const setFrom = useTranslationPrefs((s) => s.setFrom)
  const setTo = useTranslationPrefs((s) => s.setTo)

  const documents = useLiveQuery(() => listDocuments(), [])
  const annotations = useLiveQuery(() => listAllAnnotations(), [])
  const counts = useLiveQuery(() => annotationCounts(), [])
  const collections = useLiveQuery(() => listCollections(), [])
  const members = useLiveQuery(() => membershipsByDoc(), [])
  const [storage, setStorage] = useState<StorageStatus | null>(null)

  // En teléfono se entra en una sección; en tablet y escritorio siempre hay
  // una abierta, así que `null` solo existe por debajo de 640 px.
  const [pane, setPane] = useState<PaneId | null>(null)
  const [removing, setRemoving] = useState<string | null>(null)
  const current = pane ?? 'preferencias'

  const docCount = documents?.length ?? 0
  const noteCount = annotations?.length ?? 0

  // Se relee cuando cambia lo guardado: borrar o importar mueve la barra.
  useEffect(() => {
    void readStorageStatus().then(setStorage)
  }, [docCount, noteCount])

  const perCollection = useMemo(() => {
    const map = new Map<string, number>()
    const byDoc = members ?? new Map<string, string[]>()
    for (const doc of documents ?? []) {
      for (const id of byDoc.get(doc.id) ?? []) map.set(id, (map.get(id) ?? 0) + 1)
    }
    return map
  }, [documents, members])

  const meta = PANES.find((p) => p.id === current)!

  const panes: Record<PaneId, React.ReactNode> = {
    preferencias: (
      <>
        <Chapter title="Apariencia">
        <Group title="Tema">
          {tablet ? (
            <ThemeTiles
              value={pref}
              onChange={setPref}
              options={THEME_OPTIONS}
              label="Tema"
              palette={palette}
            />
          ) : (
            <OptionList value={pref} onChange={setPref} options={THEME_OPTIONS} label="Tema" />
          )}
        </Group>

        {/* Son dos y se eligen mirando, así que van en mosaico también en el
            teléfono: leer «Nieve» no dice de qué color es. */}
        <Group title="Paleta">
          <PaletteTiles
            value={palette}
            onChange={setPalette}
            options={PALETTE_OPTIONS}
            label="Paleta"
            mode={mode}
          />
        </Group>

        <Group title="Noche">
          <Slider
            id="night-dim"
            label="Atenuar"
            value={dim}
            min={0}
            max={DIM_MAX}
            step={0.05}
            format={(v) => (v === 0 ? 'Apagado' : `${Math.round(v * 100)}%`)}
            ends={['Sin atenuar', 'Más oscuro']}
            onChange={(v) => setNight({ dim: v })}
          />
          {/* La intensidad solo existe con el tono encendido: va dentro de su
              tarjeta y aparece con él, en vez de quedarse apagada al lado. */}
          <div className="flex flex-col overflow-hidden rounded-panel bg-panel ring-1 ring-hairline ring-inset">
            <SwitchRow
              label="Tono cálido"
              checked={warm}
              onChange={(on) => setNight({ warm: on })}
            />
            {warm ? (
              <div className="px-3.5 pt-3 pb-3.5">
                <Slider
                  id="night-warmth"
                  label="Intensidad"
                  value={warmth}
                  min={WARMTH_MIN}
                  max={WARMTH_MAX}
                  step={0.05}
                  format={(v) => `${Math.round(v * 100)}%`}
                  ends={['Sutil', 'Intenso']}
                  defaultValue={WARMTH_DEFAULT}
                  onChange={(v) => setNight({ warmth: v })}
                />
              </div>
            ) : null}
          </div>
        </Group>
        </Chapter>

        <Chapter title="Lectura">
        <Group title="Texto de traducciones y anotaciones">
          <Slider
            id="text-size"
            label="Tamaño"
            value={textSize}
            min={TEXT_SIZE_MIN}
            max={TEXT_SIZE_MAX}
            step={TEXT_SIZE_STEP}
            format={(v) => `${Math.round(v * 16)} px`}
            ends={[
              <span key="a" className="text-[13px] font-semibold">A</span>,
              <span key="b" className="text-[21px] leading-none font-semibold">A</span>,
            ]}
            defaultValue={TEXT_SIZE_DEFAULT}
            onChange={setTextSize}
          />
          <div
            aria-hidden
            className="flex flex-col gap-2 rounded-panel bg-sunken p-3.5 ring-1 ring-hairline ring-inset"
          >
            <span className="font-read read-quote leading-[1.6] text-ink-2">
              In a village of La Mancha, the name of which I have no desire to call to mind.
            </span>
            <span className="read-text leading-[1.55] text-ink">
              En un lugar de la Mancha, de cuyo nombre no quiero acordarme.
            </span>
          </div>
        </Group>

        <Group title="Disposición de las páginas">
          {tablet ? (
            <LayoutTiles
              value={layout}
              onChange={setLayout}
              options={LAYOUT_OPTIONS}
              label="Disposición de las páginas"
            />
          ) : (
            <OptionList
              value={layout}
              onChange={setLayout}
              options={LAYOUT_OPTIONS}
              label="Disposición de las páginas"
            />
          )}
        </Group>

        <ReadingAidSettings tablet={tablet} />

        <Group title="Traducción">
          <div className="flex items-center gap-2">
            <LanguageSelect value={from} onChange={setFrom} label="Idioma del texto" />
            <ArrowRightIcon className="size-4 shrink-0 text-ink-3" />
            <LanguageSelect value={to} onChange={setTo} label="Traducir a" />
          </div>
        </Group>
        </Chapter>

        {/* Sin puntero no hay nada que configurar. */}
        <Chapter title={coarse ? 'Señas' : 'Puntero y señas'}>
          {coarse ? null : <PointerSettings tablet={tablet} />}
          <GestureSettings />
        </Chapter>
      </>
    ),

    biblioteca: (
      <>
        <Chapter title="Colecciones y documentos">
        <Group title="Colecciones">
          <CollectionsPanel collections={collections ?? []} counts={perCollection} />
        </Group>

        <Group title="Documentos">
          <DocumentList
            documents={documents ?? []}
            counts={counts ?? new Map()}
            onRemove={setRemoving}
          />
        </Group>
        </Chapter>

        <Chapter title="Datos">
        <Group title="Espacio">
          <StorageCard status={storage} documents={docCount} annotations={noteCount} />
        </Group>
        <BackupPanel />
        </Chapter>
      </>
    ),
  }

  const closeButton = (
    <button
      type="button"
      onClick={back}
      aria-label="Cerrar los ajustes"
      className="grid size-9 shrink-0 place-items-center rounded-btn bg-fill text-ink-2 transition-colors duration-150 ease-out hover:bg-fill-hover hover:text-ink sm:size-[30px]"
    >
      <CloseIcon className="size-4" />
    </button>
  )

  const removingDocs = (documents ?? []).filter((d) => d.id === removing)

  const content = (
    <>
      {/* Cada capítulo es una columna, según el ancho del panel y no de la
          ventana: una en tablet y teléfono, dos y tres cuando el escritorio
          da para ello. El canalón es ancho para que las columnas no se lean
          como una sola rejilla. */}
      <div className="grid grid-cols-1 items-start gap-x-16 gap-y-12 @[1040px]:grid-cols-2 @[1560px]:grid-cols-3">
        {panes[current]}
      </div>
      {removingDocs.length > 0 ? (
        <DeleteDialog
          docs={removingDocs}
          notes={counts?.get(removingDocs[0]!.id) ?? 0}
          onCancel={() => setRemoving(null)}
          onConfirm={() => {
            void softDeleteDocument(removingDocs[0]!.id)
            setRemoving(null)
          }}
        />
      ) : null}
    </>
  )

  /* ── Escritorio: raíl de secciones y una columna de lectura ───────────── */
  if (shelf) {
    return (
      <div className="settings-type flex h-dvh overflow-hidden bg-canvas">
        <div className="flex w-[244px] shrink-0 flex-col gap-4 px-3 pt-5 pb-4 pl-[18px]">
          <button
            type="button"
            onClick={back}
            aria-label="Cerrar los ajustes"
            className="flex h-7 items-center gap-1.5 rounded-ctl px-2 text-label font-medium text-ink-3 transition-colors duration-150 ease-out hover:bg-fill hover:text-ink-2"
          >
            <ArrowLeftIcon className="size-4" />
            Biblioteca
          </button>
          <h1 className="px-2 text-display font-bold tracking-[-0.025em]">Ajustes</h1>

          <div role="tablist" aria-label="Secciones de ajustes" className="flex flex-col gap-0.5">
            {PANES.map(({ id, label, Icon }) => {
              const active = current === id
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setPane(id)}
                  className={`flex h-[34px] items-center gap-2.5 rounded-btn px-2.5 text-left transition-colors duration-150 ease-out ${
                    active ? 'bg-surface text-ink shadow-hair' : 'text-ink-2 hover:bg-fill'
                  }`}
                >
                  <span
                    className={`grid size-[22px] shrink-0 place-items-center rounded-tip ${
                      active ? 'bg-accent text-white' : 'bg-fill text-ink-3'
                    }`}
                  >
                    <Icon className="size-3.5" />
                  </span>
                  <span className={`text-label ${active ? 'font-semibold' : 'font-medium'}`}>
                    {label}
                  </span>
                </button>
              )
            })}
          </div>

          <div className="flex-1" />
          <p className="px-2.5 text-eyebrow tracking-normal normal-case text-ink-dim">
            Lecture XI {__APP_VERSION__.replace(/\.0$/, '')}
          </p>
        </div>

        <main className="@container mr-4 mb-4 flex-1 overflow-y-auto rounded-card border border-hairline bg-sunken">
          <div className="flex max-w-[680px] flex-col gap-7 px-12 py-10 @[1040px]:max-w-[1180px] @[1560px]:max-w-[1680px]">
            <h2 className="text-display font-bold tracking-[-0.025em]">{meta.label}</h2>
            {content}
          </div>
        </main>
      </div>
    )
  }

  /* ── Tablet: las mismas secciones como pestañas y una sola columna ────── */
  if (tablet) {
    return (
      <div className="settings-type min-h-dvh bg-canvas">
        <div className="mx-auto flex w-full max-w-[720px] flex-col gap-6 px-7 pt-8 pb-16">
          <header className="flex items-center gap-3">
            <h1 className="flex-1 text-hero font-bold tracking-[-0.03em]">Ajustes</h1>
            {closeButton}
          </header>

          <div
            role="tablist"
            aria-label="Secciones de ajustes"
            className="-mx-7 flex gap-2 overflow-x-auto px-7 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {PANES.map(({ id, label }) => {
              const active = current === id
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setPane(id)}
                  className={`flex h-10 shrink-0 items-center rounded-full px-4 text-label whitespace-nowrap transition-colors duration-150 ease-out ${
                    active
                      ? 'bg-ink font-semibold text-canvas'
                      : 'bg-panel font-medium text-ink-2 ring-1 ring-hairline ring-inset'
                  }`}
                >
                  {label}
                </button>
              )
            })}
          </div>

          {content}

          <p className="text-center text-meta text-ink-dim">
            Lecture XI {__APP_VERSION__.replace(/\.0$/, '')}
          </p>
        </div>
      </div>
    )
  }

  /* ── Teléfono: índice de filas, y se entra en una ─────────────────────── */
  if (pane === null) {
    return (
      <div className="settings-type min-h-dvh bg-canvas">
        <div className="flex flex-col gap-5 px-4 pt-6 pb-[calc(3rem+env(safe-area-inset-bottom))]">
          <header className="flex items-center gap-3">
            <h1 className="flex-1 text-hero font-bold tracking-[-0.03em]">Ajustes</h1>
            {closeButton}
          </header>

          <nav aria-label="Secciones de ajustes" className="flex flex-col overflow-hidden rounded-card bg-panel ring-1 ring-hairline ring-inset">
            {PANES.map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setPane(id)}
                className="flex h-14 items-center gap-3.5 border-b border-hairline px-4 text-left last:border-b-0"
              >
                <span className="grid size-7 shrink-0 place-items-center rounded-btn bg-fill text-ink-2">
                  <Icon className="size-4" />
                </span>
                <span className="flex-1 text-lead font-medium">{label}</span>
                <ChevronRightIcon className="size-[17px] shrink-0 text-ink-dim" />
              </button>
            ))}
          </nav>

          <p className="text-center text-meta text-ink-dim">
            Lecture XI {__APP_VERSION__.replace(/\.0$/, '')}
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="settings-type min-h-dvh bg-canvas">
      <div className="flex flex-col gap-5 px-4 pt-6 pb-[calc(3rem+env(safe-area-inset-bottom))]">
        <button
          type="button"
          onClick={() => setPane(null)}
          className="-ml-1.5 flex h-11 items-center gap-1 self-start pr-3 text-lead font-medium text-accent-ink"
        >
          <ArrowLeftIcon className="size-[18px]" />
          Ajustes
        </button>
        <header className="flex items-center gap-3">
          <h1 className="flex-1 text-hero font-bold tracking-[-0.03em]">{meta.label}</h1>
          {closeButton}
        </header>
        {content}
      </div>
    </div>
  )
}
