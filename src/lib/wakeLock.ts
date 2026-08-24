/** Lo que se devuelve al pedir que la pantalla no se apague. Solo `release`:
 *  el sentinel del navegador trae además un `released`, pero aquí no se mira
 *  —ver abajo—, y pedirlo obligaría a las pruebas a fingir una bandera que no
 *  decide nada. Estructural, así que el del navegador encaja sin adaptador. */
export interface WakeLockSentinel {
  release: () => Promise<void>
}

export interface WakeLockDeps {
  request: () => Promise<WakeLockSentinel>
  visible: () => boolean
  /** Suscribe y devuelve cómo darse de baja. */
  onVisibilityChange: (listener: () => void) => () => void
}

/** Mantiene la pantalla encendida mientras se lee. Devuelve cómo pararlo.
 *
 *  El navegador suelta el lock al ocultar la pestaña y **no lo devuelve** al
 *  volver: hay que volver a pedirlo. Sin eso funciona una vez y deja de
 *  funcionar en cuanto se atiende un mensaje, que es justo cuando se nota. */
export function keepAwake(deps: WakeLockDeps): () => void {
  let held: WakeLockSentinel | null = null
  let stopped = false

  const acquire = async (): Promise<void> => {
    if (stopped || held !== null || !deps.visible()) return
    try {
      const sentinel = await deps.request()
      // Se puede haber salido del lector mientras el navegador lo pensaba: el
      // sentinel que llega tarde no tiene dueño y hay que soltarlo a mano.
      if (stopped) void sentinel.release()
      else held = sentinel
    } catch {
      // Chrome se niega con el ahorro de batería puesto. No es un fallo que
      // reportar: es que hoy no toca.
    }
  }

  const unsubscribe = deps.onVisibilityChange(() => {
    if (!deps.visible()) {
      // Al ocultar la pestaña el navegador suelta el lock él solo. Se suelta
      // también la referencia, y no se mira `sentinel.released`: la spec no
      // promete que la bandera esté puesta ya cuando llega el aviso, y
      // fiarse de ella deja la pantalla apagándose a partir del primer
      // cambio de app en los navegadores que la ponen después.
      held = null
      return
    }
    void acquire()
  })

  void acquire()

  return () => {
    stopped = true
    unsubscribe()
    void held?.release()
    held = null
  }
}

/** Los deps de verdad, o `null` si el navegador no tiene la API: iOS por
 *  debajo de Safari 16.4 y Firefox por debajo de 126. Ahí no hay sustituto
 *  decente —el truco del vídeo en bucle gasta batería para ahorrar batería—,
 *  así que simplemente no ocurre y no se avisa de nada. */
export function browserWakeLock(): WakeLockDeps | null {
  if (!('wakeLock' in navigator)) return null
  const { wakeLock } = navigator
  return {
    request: () => wakeLock.request('screen'),
    visible: () => document.visibilityState === 'visible',
    onVisibilityChange: (listener) => {
      document.addEventListener('visibilitychange', listener)
      return () => document.removeEventListener('visibilitychange', listener)
    },
  }
}
