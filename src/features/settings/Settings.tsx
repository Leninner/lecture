import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowRightIcon, CloseIcon } from '../../components/icons'
import { Segmented } from '../../components/Segmented'
import { annotationCounts, listAllAnnotations, listDocuments, softDeleteDocument } from '../../lib/db'
import { readStorageStatus, type StorageStatus } from '../../lib/storage'
import { type LangCode, LANGUAGES } from '../../lib/translate'
import { LAYOUT_OPTIONS, useLayoutPref } from '../../store/layout'
import { useRoute } from '../../store/route'
import { THEME_OPTIONS, useTheme } from '../../store/theme'
import { useTranslationPrefs } from '../../store/translation'
import { BackupPanel } from './BackupPanel'
import { DocumentList } from './DocumentList'
import { StorageCard } from './StorageCard'

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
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
    className="min-w-0 flex-1 rounded-ctl bg-fill px-2.5 py-[7px] text-label font-medium text-ink transition-colors duration-150 ease-out hover:bg-fill-hover"
  >
    {LANGUAGES.map((language) => (
      <option key={language.code} value={language.code}>
        {language.label}
      </option>
    ))}
  </select>
)

/** Pantalla 06. Es una ruta y no un modal: en móvil ocupa la pantalla entera y
 *  el atrás del navegador tiene que cerrarla de verdad. */
export function Settings() {
  const back = useRoute((s) => s.back)
  const pref = useTheme((s) => s.pref)
  const setPref = useTheme((s) => s.setPref)
  const layout = useLayoutPref((s) => s.pref)
  const setLayout = useLayoutPref((s) => s.setPref)
  const from = useTranslationPrefs((s) => s.from)
  const to = useTranslationPrefs((s) => s.to)
  const setFrom = useTranslationPrefs((s) => s.setFrom)
  const setTo = useTranslationPrefs((s) => s.setTo)

  const documents = useLiveQuery(() => listDocuments(), [])
  const annotations = useLiveQuery(() => listAllAnnotations(), [])
  const counts = useLiveQuery(() => annotationCounts(), [])
  const [storage, setStorage] = useState<StorageStatus | null>(null)

  const docCount = documents?.length ?? 0
  const noteCount = annotations?.length ?? 0

  // Se relee cuando cambia lo guardado: borrar o importar mueve la barra.
  useEffect(() => {
    void readStorageStatus().then(setStorage)
  }, [docCount, noteCount])

  return (
    <div className="min-h-dvh bg-canvas sm:py-10">
      <section className="mx-auto flex w-full max-w-[380px] flex-col gap-[22px] bg-panel p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:rounded-card sm:pb-5 sm:shadow-window">
        <header className="flex items-center">
          <h1 className="text-title font-bold">Ajustes</h1>
          <span className="flex-1" />
          <button
            type="button"
            onClick={back}
            aria-label="Cerrar los ajustes"
            className="grid size-[26px] place-items-center rounded-ctl bg-fill text-ink-2 transition-colors duration-150 ease-out hover:bg-fill-hover hover:text-ink"
          >
            <CloseIcon className="size-3.5" />
          </button>
        </header>

        <Section title="Almacenamiento">
          <StorageCard status={storage} documents={docCount} annotations={noteCount} />
        </Section>

        <Section title="Tema">
          <Segmented value={pref} onChange={setPref} options={THEME_OPTIONS} fill label="Tema" />
        </Section>

        <Section title="Disposición de las páginas">
          <Segmented
            value={layout}
            onChange={setLayout}
            options={LAYOUT_OPTIONS}
            fill
            label="Disposición de las páginas"
          />
          <p className="text-meta leading-[1.55] text-ink-3">
            Con «Auto» se pagina en pantallas táctiles y se hace scroll continuo con ratón. «Libro»
            necesita una pantalla de al menos 1024&nbsp;px; por debajo se lee continuo.
          </p>
        </Section>

        <Section title="Traducción">
          <div className="flex items-center gap-2">
            <LanguageSelect value={from} onChange={setFrom} label="Idioma del texto" />
            <ArrowRightIcon className="size-4 shrink-0 text-ink-3" />
            <LanguageSelect value={to} onChange={setTo} label="Traducir a" />
          </div>
          <p className="text-meta leading-[1.55] text-ink-3">
            Al soltar una selección, el popover ofrece traducirla. En Chrome y Edge de escritorio
            se resuelve en el propio dispositivo; en el resto se consulta MyMemory, que es lo único
            que sale de aquí y solo al pulsar. Lo traducido queda en caché: repetirlo no gasta
            cuota ni necesita red.
          </p>
        </Section>

        <Section title="Documentos">
          <DocumentList
            documents={documents ?? []}
            counts={counts ?? new Map()}
            onRemove={(id) => void softDeleteDocument(id)}
          />
        </Section>

        <BackupPanel />

        {/* No es un botón muerto: es un aviso de qué no hay todavía, y por qué
            el modelo de datos lleva `deviceId` y `updatedAt` desde el día uno. */}
        <section className="flex flex-col gap-2 opacity-55">
          <div className="flex items-center gap-2">
            <h2 className="eyebrow">Sincronización entre dispositivos</h2>
            <span className="rounded-tip bg-fill px-[7px] py-[3px] text-[10px] font-semibold tracking-[0.04em] uppercase text-ink-3">
              Pronto
            </span>
          </div>
          <p className="text-meta leading-[1.55] text-ink-3">
            Tus anotaciones seguirán siendo tuyas: cifradas en el dispositivo antes de salir.
          </p>
        </section>

        <p className="text-eyebrow tracking-normal normal-case text-ink-dim">
          Lecture XI {__APP_VERSION__.replace(/\.0$/, '')} · funciona sin conexión
        </p>
      </section>
    </div>
  )
}
