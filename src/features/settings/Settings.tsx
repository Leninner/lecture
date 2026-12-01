import { useEffect, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  BooksIcon,
  ChevronRightIcon,
  CloseIcon,
  ContrastIcon,
  InfoIcon,
  LockIcon,
  PageIcon,
  TranslateIcon,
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
import { DIM_MAX, useNight, WARMTH_MAX, WARMTH_MIN } from '../../store/nightLight'
import { PALETTE_OPTIONS, THEME_OPTIONS, useTheme } from '../../store/theme'
import {
  TEXT_SIZE_MAX,
  TEXT_SIZE_MIN,
  TEXT_SIZE_STEP,
  useTextSize,
} from '../../store/textSize'
import { useTranslationPrefs } from '../../store/translation'
import { BackupPanel } from './BackupPanel'
import { CollectionsPanel } from './CollectionsPanel'
import { CursorSettings, Slider, SwitchRow } from './CursorSettings'
import { DocumentList } from './DocumentList'
import { GestureSettings } from './GestureSettings'
import { LayoutTiles, OptionList, PaletteTiles, ThemeTiles } from './OptionTiles'
import { StorageCard } from './StorageCard'

const SHELF = '(min-width: 1024px)'
const TABLET = '(min-width: 640px)'

type PaneId = 'apariencia' | 'traduccion' | 'biblioteca' | 'almacenamiento' | 'acerca'

const PANES: ReadonlyArray<{
  id: PaneId
  label: string
  blurb: string
  Icon: typeof BooksIcon
}> = [
  {
    id: 'apariencia',
    label: 'Apariencia',
    blurb: 'Cómo se ve la app, cómo se colocan las páginas y cómo se sigue el renglón.',
    Icon: ContrastIcon,
  },
  {
    id: 'traduccion',
    label: 'Traducción',
    blurb: 'Qué idioma esperas encontrar y a cuál quieres llegar.',
    Icon: TranslateIcon,
  },
  {
    id: 'biblioteca',
    label: 'Biblioteca',
    blurb: 'Tus colecciones y los documentos que hay guardados.',
    Icon: BooksIcon,
  },
  {
    id: 'almacenamiento',
    label: 'Almacenamiento',
    blurb: 'Cuánto ocupa todo y cómo llevártelo a otro sitio.',
    Icon: PageIcon,
  },
  {
    id: 'acerca',
    label: 'Acerca de',
    blurb: 'Versión, privacidad y lo que todavía no existe.',
    Icon: InfoIcon,
  },
]

const Group = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="flex flex-col gap-2.5">
    <h2 className="eyebrow">{title}</h2>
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
  const current = pane ?? 'apariencia'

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
    apariencia: (
      <>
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
            format={(v) => (v === 0 ? 'No' : `${Math.round(v * 100)}%`)}
            onChange={(v) => setNight({ dim: v })}
          />
          <div className="flex flex-col overflow-hidden rounded-panel bg-panel ring-1 ring-hairline ring-inset">
            <SwitchRow
              label="Tono cálido"
              hint="Tiñe la pantalla de un tono cálido, más cómodo de noche."
              checked={warm}
              onChange={(on) => setNight({ warm: on })}
            />
          </div>
          <Slider
            id="night-warmth"
            label="Intensidad del tono"
            value={warmth}
            min={WARMTH_MIN}
            max={WARMTH_MAX}
            step={0.05}
            format={(v) => `${Math.round(v * 100)}%`}
            disabled={!warm}
            onChange={(v) => setNight({ warmth: v })}
          />
          <p className="text-meta leading-[1.55] text-ink-3">
            Atenuar baja el brillo por debajo del mínimo del sistema: es lo que más ayuda a leer de
            noche, también en modo oscuro.
          </p>
        </Group>

        <Group title="Texto de traducciones y anotaciones">
          <Slider
            id="text-size"
            label="Tamaño"
            value={textSize}
            min={TEXT_SIZE_MIN}
            max={TEXT_SIZE_MAX}
            step={TEXT_SIZE_STEP}
            format={(v) => `${Math.round(v * 16)} px`}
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
          <p className="text-meta leading-[1.55] text-ink-3">
            Con «Auto» se pagina en pantallas táctiles y se hace scroll continuo con ratón. «Libro»
            necesita una pantalla de al menos 1024&nbsp;px; por debajo se lee continuo.
          </p>
        </Group>

        <CursorSettings tablet={tablet} coarse={coarse} />
        <GestureSettings />
      </>
    ),

    traduccion: (
      <Group title="Idiomas">
        <div className="flex items-center gap-2">
          <LanguageSelect value={from} onChange={setFrom} label="Idioma del texto" />
          <ArrowRightIcon className="size-4 shrink-0 text-ink-3" />
          <LanguageSelect value={to} onChange={setTo} label="Traducir a" />
        </div>
        <p className="text-meta leading-[1.55] text-ink-3">
          Al soltar una selección, el popover ofrece traducirla. En Chrome y Edge de escritorio se
          resuelve en el propio dispositivo; en el resto se consulta MyMemory, que es lo único que
          sale de aquí y solo al pulsar. Lo traducido queda en caché: repetirlo no gasta cuota ni
          necesita red.
        </p>
      </Group>
    ),

    biblioteca: (
      <>
        <Group title="Colecciones">
          <CollectionsPanel collections={collections ?? []} counts={perCollection} />
        </Group>

        <Group title="Documentos">
          <DocumentList
            documents={documents ?? []}
            counts={counts ?? new Map()}
            onRemove={(id) => void softDeleteDocument(id)}
          />
        </Group>
      </>
    ),

    almacenamiento: (
      <>
        <Group title="Espacio">
          <StorageCard status={storage} documents={docCount} annotations={noteCount} />
        </Group>
        <BackupPanel />
      </>
    ),

    acerca: (
      <>
        <Group title="Esta copia">
          <div className="flex flex-col overflow-hidden rounded-panel bg-sunken">
            <p className="flex items-center gap-3 border-b border-hairline px-3.5 py-3 text-label">
              <span className="flex-1 font-semibold">Versión</span>
              <span className="tnum text-meta text-ink-3">
                {__APP_VERSION__.replace(/\.0$/, '')} · funciona sin conexión
              </span>
            </p>
            <p className="flex items-center gap-3 px-3.5 py-3">
              <span className="flex flex-1 flex-col gap-0.5">
                <span className="text-label font-semibold">Todo local</span>
                <span className="text-meta text-ink-3">
                  Los documentos y las notas no salen de este navegador.
                </span>
              </span>
              <span className="size-2 shrink-0 rounded-full bg-accent" />
            </p>
          </div>
        </Group>

        {/* No es un botón muerto: es un aviso de qué no hay todavía, y por qué
            el modelo de datos lleva `deviceId` y `updatedAt` desde el día uno. */}
        <section className="flex flex-col gap-2 opacity-55">
          <div className="flex items-center gap-2">
            <h2 className="eyebrow">Sincronización entre dispositivos</h2>
            <span className="rounded-tip bg-fill px-[7px] py-[3px] text-[10px] font-semibold tracking-[0.04em] text-ink-3 uppercase">
              Pronto
            </span>
          </div>
          <p className="text-meta leading-[1.55] text-ink-3">
            Tus anotaciones seguirán siendo tuyas: cifradas en el dispositivo antes de salir.
          </p>
        </section>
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

  const content = <div className="flex flex-col gap-7">{panes[current]}</div>

  /* ── Escritorio: raíl de secciones y una columna de lectura ───────────── */
  if (shelf) {
    return (
      <div className="flex h-dvh overflow-hidden bg-canvas">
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
            Lecture XI {__APP_VERSION__.replace(/\.0$/, '')} · sin conexión
          </p>
        </div>

        <main className="mr-4 mb-4 flex-1 overflow-y-auto rounded-card border border-hairline bg-sunken">
          <div className="flex max-w-[680px] flex-col gap-7 px-12 py-10">
            <header className="flex flex-col gap-1.5">
              <h2 className="text-display font-bold tracking-[-0.025em]">{meta.label}</h2>
              <p className="text-label leading-[1.5] text-ink-3">{meta.blurb}</p>
            </header>
            {content}
          </div>
        </main>
      </div>
    )
  }

  /* ── Tablet: las mismas secciones como pestañas y una sola columna ────── */
  if (tablet) {
    return (
      <div className="min-h-dvh bg-canvas">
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

          <p className="text-label leading-[1.5] text-ink-3">{meta.blurb}</p>
          {content}
        </div>
      </div>
    )
  }

  /* ── Teléfono: índice de filas, y se entra en una ─────────────────────── */
  if (pane === null) {
    return (
      <div className="min-h-dvh bg-canvas">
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

          <div className="flex items-start gap-3 rounded-card bg-accent-soft p-4">
            <LockIcon className="size-[18px] shrink-0 text-accent-ink" />
            <p className="flex flex-col gap-1">
              <span className="text-label font-semibold text-accent-ink">Todo local</span>
              <span className="text-meta leading-[1.5] text-ink-2">
                Tus libros y tus notas se guardan en este dispositivo. No hay cuenta ni servidor.
              </span>
            </p>
          </div>

          <p className="text-center text-meta text-ink-dim">
            Lecture XI {__APP_VERSION__.replace(/\.0$/, '')} · funciona sin conexión
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-dvh bg-canvas">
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
