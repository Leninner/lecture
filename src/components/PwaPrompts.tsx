import type { ReactNode } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { usePwa } from '../store/pwa'
import { DownloadIcon, RefreshIcon } from './icons'

interface CardProps {
  icon: ReactNode
  title: string
  detail: string
  action: string
  onAction: () => void
  onDismiss: () => void
  /** En móvil el lector tiene barra inferior: la tarjeta se sube por encima. */
  raised: boolean
}

/** La tarjeta flotante del design 02: abajo a la izquierda, con desenfoque. */
function Card({ icon, title, detail, action, onAction, onDismiss, raised }: CardProps) {
  return (
    <div
      className={`fixed left-4 z-40 flex max-w-[calc(100vw-2rem)] animate-fade-up items-center gap-3.5 rounded-panel bg-panel/85 p-3 pr-3.5 shadow-window backdrop-blur-[20px] sm:left-5 sm:max-w-[520px] ${
        raised ? 'bottom-[84px] sm:bottom-5' : 'bottom-[calc(1rem+env(safe-area-inset-bottom))] sm:bottom-5'
      }`}
    >
      <span className="grid size-7 shrink-0 place-items-center rounded-btn bg-accent-soft text-accent-ink">
        {icon}
      </span>
      <div className="min-w-0">
        <p className="text-label font-semibold tracking-[-0.01em] sm:whitespace-nowrap">{title}</p>
        <p className="text-meta text-ink-3">{detail}</p>
      </div>
      <div className="ml-2 flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={onDismiss}
          className="h-8 rounded-btn px-2.5 text-meta font-[550] text-ink-3 transition-colors duration-150 ease-out hover:text-ink"
        >
          Ahora no
        </button>
        <button
          type="button"
          onClick={onAction}
          className="h-8 rounded-btn bg-accent px-3.5 text-meta font-semibold text-white transition-colors duration-150 ease-out hover:bg-accent-hover"
        >
          {action}
        </button>
      </div>
    </div>
  )
}

/** Instalar y actualizar. Nunca los dos a la vez: si hay versión nueva, eso es
 *  lo urgente. */
export function PwaPrompts({ raised = false }: { raised?: boolean }) {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW()

  const offer = usePwa((s) => s.offer)
  const dismissed = usePwa((s) => s.dismissed)
  const installed = usePwa((s) => s.installed)
  const install = usePwa((s) => s.install)
  const dismiss = usePwa((s) => s.dismiss)

  if (needRefresh) {
    return (
      <Card
        raised={raised}
        icon={<RefreshIcon className="size-[15px]" />}
        title="Hay una versión nueva de Lecture XI"
        detail="Se aplica al recargar. Tus documentos y notas no se tocan."
        action="Actualizar"
        onAction={() => void updateServiceWorker(true)}
        onDismiss={() => setNeedRefresh(false)}
      />
    )
  }

  if (!offer || dismissed || installed) return null

  return (
    <Card
      raised={raised}
      icon={<DownloadIcon className="size-[15px]" />}
      title="Instala Lecture XI para acceso offline"
      detail="Se añade al Dock. Sigue sin cuenta."
      action="Instalar"
      onAction={() => void install()}
      onDismiss={dismiss}
    />
  )
}
