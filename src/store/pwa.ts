import { create } from 'zustand'

/** El evento que Chromium dispara cuando la app cumple los requisitos de
 *  instalación. No está en lib.dom: se declara aquí. Safari y Firefox no lo
 *  disparan nunca, y entonces el banner sencillamente no aparece. */
interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const DISMISSED = 'lecture-xi.installDismissed'

const wasDismissed = (): boolean => {
  try {
    return localStorage.getItem(DISMISSED) === '1'
  } catch {
    return false
  }
}

interface PwaStore {
  /** Guardado del evento: solo se puede pedir la instalación desde un gesto. */
  offer: InstallPromptEvent | null
  dismissed: boolean
  installed: boolean
  install: () => Promise<void>
  dismiss: () => void
}

export const usePwa = create<PwaStore>()((set, get) => ({
  offer: null,
  dismissed: wasDismissed(),
  installed: window.matchMedia('(display-mode: standalone)').matches,

  install: async () => {
    const { offer } = get()
    if (!offer) return
    // El evento es de un solo uso: se suelte como se suelte, ya no vale.
    set({ offer: null })
    await offer.prompt()
    const { outcome } = await offer.userChoice
    if (outcome === 'dismissed') get().dismiss()
  },

  dismiss: () => {
    try {
      localStorage.setItem(DISMISSED, '1')
    } catch {
      // Storage bloqueado: el descarte vale para esta sesión y ya.
    }
    set({ dismissed: true, offer: null })
  },
}))

window.addEventListener('beforeinstallprompt', (event) => {
  // Sin esto Chrome pinta su propia barra y no deja elegir el momento.
  event.preventDefault()
  usePwa.setState({ offer: event as InstallPromptEvent })
})

window.addEventListener('appinstalled', () => {
  usePwa.setState({ installed: true, offer: null })
})
