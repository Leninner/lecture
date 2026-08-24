import { useEffect } from 'react'
import { browserWakeLock, keepAwake } from '../../lib/wakeLock'

/** Mientras haya un documento abierto, la pantalla no se apaga.
 *
 *  Sin ajuste y sin botón a propósito: leer *es* el caso en el que nadie toca
 *  el cristal durante minutos, así que no hay nada que preguntar. Al salir del
 *  lector se suelta, y el navegador lo suelta también al ocultar la pestaña,
 *  así que no queda encendido de fondo. */
export function useWakeLock(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return
    const deps = browserWakeLock()
    if (!deps) return
    return keepAwake(deps)
  }, [enabled])
}
