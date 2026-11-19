import { useEffect } from 'react'
import { HIGHLIGHTS } from '../../lib/highlights'
import { useAnnotations } from '../../store/annotations'
import { useCursorPrefs } from '../../store/cursor'
import { useGestures } from '../../store/gestures'
import { usePalette } from '../../store/palette'
import { useReader } from '../../store/reader'

const FIELDS = /^(INPUT|TEXTAREA|SELECT)$/

/** Atajos del lector. `⌘K` sigue libre: se la queda la paleta de comandos de
 *  la fase 4, junto a los ajustes y la exportación. */
export function useShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // Con la paleta abierta manda ella: su Escape la cierra, no la búsqueda.
      if (usePalette.getState().open) return
      const reader = useReader.getState()
      const notes = useAnnotations.getState()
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
          case 'j':
          case 'J':
            event.preventDefault()
            notes.togglePanel()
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

      // Escape va por encima del guardián de escritura: cerrar la nota se pide
      // justo mientras se está escribiendo en ella.
      if (event.key === 'Escape') {
        // Leyendo una traducción, Escape vuelve a las herramientas: cerrar el
        // popover entero obligaría a volver a seleccionar la frase.
        if (notes.translating) {
          notes.setTranslating(false)
          return
        }
        if (notes.draft) {
          notes.closeDraft()
          return
        }
        if (notes.editing) {
          notes.edit(null)
          return
        }
        if (reader.search.open) {
          reader.openSearch(false)
          return
        }
      }
      if (typing || mod || event.shiftKey) return

      // 1–5 solo hacen algo cuando hay a qué aplicarlo: con el popover abierto
      // o sobre la anotación elegida. Nunca cambian un ajuste invisible.
      const highlight = HIGHLIGHTS.find((h) => h.shortcut === event.key)
      if (highlight && !notes.translating) {
        if (notes.draft) {
          event.preventDefault()
          void notes.apply(highlight.id)
        } else if (notes.selected) {
          event.preventDefault()
          void notes.recolor(notes.selected, highlight.id)
        }
        return
      }

      // La ayuda de lectura se enciende y se apaga sin ir a los ajustes.
      if (event.key === 'l' || event.key === 'L') {
        event.preventDefault()
        useCursorPrefs.getState().toggleAid()
        return
      }

      // Lectura con señas: encender y apagar la cámara.
      if (event.key === 'g' || event.key === 'G') {
        event.preventDefault()
        useGestures.getState().toggle()
        return
      }

      // Arriba, abajo, av pág y espacio los lleva el propio contenedor de
      // scroll, que va enfocado; aquí solo el salto de hueco completo.
      if (event.key === 'ArrowRight') {
        event.preventDefault()
        reader.stepSlot(1)
      }
      if (event.key === 'ArrowLeft') {
        event.preventDefault()
        reader.stepSlot(-1)
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}
