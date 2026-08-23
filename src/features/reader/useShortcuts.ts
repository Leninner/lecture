import { useEffect } from 'react'
import { useReader } from '../../store/reader'

const FIELDS = /^(INPUT|TEXTAREA|SELECT)$/

/** Atajos del lector. Los que aún no tienen dueño (⌘K, 1–5) se dejan libres
 *  a propósito: los reclaman las anotaciones y los ajustes. */
export function useShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const reader = useReader.getState()
      const target = event.target as HTMLElement | null
      const typing = Boolean(target?.isContentEditable) || FIELDS.test(target?.tagName ?? '')
      const mod = event.metaKey || event.ctrlKey

      if (mod && !event.altKey) {
        switch (event.key) {
          case 'f':
          case 'F':
            event.preventDefault()
            reader.openSearch(true)
            return
          case '\\':
            event.preventDefault()
            reader.toggleSidebar()
            return
          case '=':
          case '+':
            event.preventDefault()
            reader.zoomBy(1)
            return
          case '-':
            event.preventDefault()
            reader.zoomBy(-1)
            return
          case '0':
            event.preventDefault()
            reader.setFit('width')
            return
        }
      }

      if (event.key === 'Escape' && reader.search.open) {
        reader.openSearch(false)
        return
      }
      if (typing || mod || event.shiftKey) return

      // Arriba, abajo, av pág y espacio los lleva el propio contenedor de
      // scroll, que va enfocado; aquí solo el salto de página completa.
      if (event.key === 'ArrowRight') {
        event.preventDefault()
        reader.goToPage(reader.page + 1)
      }
      if (event.key === 'ArrowLeft') {
        event.preventDefault()
        reader.goToPage(reader.page - 1)
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}
