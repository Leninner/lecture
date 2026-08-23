import { useEffect, useState } from 'react'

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
