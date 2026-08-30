import { useEffect, useState } from 'react'

/** El corte entre «teléfono» y «escritorio» del lector. Vive aquí porque lo
 *  miran el shell —para elegir barra o dock— y la lista de páginas —para saber
 *  si tiene que reservar hueco a unas barras superpuestas—. */
export const WIDE = '(min-width: 768px)'

/** Pantalla que se toca con el dedo. No es lo mismo que «estrecha»: una tablet
 *  en horizontal trae la maquetación de escritorio y sigue sin ratón, y la
 *  selección de texto tiene que dejar de ser la del sistema en las dos. */
export const COARSE = '(pointer: coarse)'

/** Consulta de medios como estado. El lector la usa para montar el panel
 *  lateral *o* el cajón de móvil, nunca los dos: duplicar las miniaturas
 *  duplicaría también el trabajo de renderizarlas. */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches)

  useEffect(() => {
    const list = window.matchMedia(query)
    const sync = () => setMatches(list.matches)
    sync()
    list.addEventListener('change', sync)
    return () => list.removeEventListener('change', sync)
  }, [query])

  return matches
}
