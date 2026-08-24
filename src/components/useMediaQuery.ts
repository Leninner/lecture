import { useEffect, useState } from 'react'

/** El corte entre «teléfono» y «escritorio» del lector. Vive aquí porque lo
 *  miran el shell —para elegir barra o dock— y la lista de páginas —para saber
 *  si tiene que reservar hueco a unas barras superpuestas—. */
export const WIDE = '(min-width: 768px)'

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
