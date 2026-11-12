import { useMemo } from 'react'
import { useCursorPrefs } from '../../store/cursor'
import { cursorValue } from './cursorArt'

/** El cursor del lector como variables CSS. Con «Sistema», o con el dedo,
 *  no se toca nada. */
export function useCursorStyle(enabled: boolean): {
  attr: string | undefined
  style: React.CSSProperties | undefined
} {
  const pointer = useCursorPrefs((s) => s.pointer)
  const size = useCursorPrefs((s) => s.size)
  const boost = useCursorPrefs((s) => s.boost)

  return useMemo(() => {
    if (!enabled || pointer === 'system') return { attr: undefined, style: undefined }
    // El invertido no lo puede pintar el navegador: lo dibuja `PointerFx`.
    if (pointer === 'invert') return { attr: 'invert', style: undefined }
    const scale = size * boost
    return {
      attr: pointer,
      style: {
        ['--cur-arrow' as string]: cursorValue('arrow', pointer, scale),
        ['--cur-text' as string]: cursorValue('text', pointer, scale),
      },
    }
  }, [enabled, pointer, size, boost])
}
