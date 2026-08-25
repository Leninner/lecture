import { useCallback, useEffect, useRef, useState } from 'react'
import { type FailureKind, type LangCode, translate, TranslationError } from '../../lib/translate'

export type TranslationState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'done'; text: string }
  | { status: 'error'; kind: FailureKind }

const IDLE: TranslationState = { status: 'idle' }

/** Traducir no arranca solo: se pide con `run()` al pulsar. La caché, el
 *  proveedor y el tope viven en `lib/translate`; aquí solo el estado de la
 *  vista y el aborto.
 *
 *  El estado se guarda junto a la clave a la que pertenece y se **deriva** en
 *  el render. Resetearlo desde un efecto al cambiar de selección costaría un
 *  render de más y dejaría un frame con la traducción de la frase anterior. */
export function useTranslation(
  text: string,
  from: LangCode,
  to: LangCode,
): { state: TranslationState; run: () => void } {
  const key = `${from}|${to}|${text}`
  const [entry, setEntry] = useState<{ key: string; state: TranslationState }>({
    key,
    state: IDLE,
  })
  const pending = useRef<AbortController | null>(null)

  // Cambiar de selección o de par invalida lo que hubiera en vuelo.
  useEffect(
    () => () => {
      pending.current?.abort()
      pending.current = null
    },
    [key],
  )

  const run = useCallback(() => {
    pending.current?.abort()
    const controller = new AbortController()
    pending.current = controller
    setEntry({ key, state: { status: 'loading' } })

    translate(text, from, to, controller.signal).then(
      (result) => {
        if (!controller.signal.aborted) setEntry({ key, state: { status: 'done', text: result } })
      },
      (error: unknown) => {
        if (controller.signal.aborted) return
        setEntry({
          key,
          state: {
            status: 'error',
            kind: error instanceof TranslationError ? error.kind : 'failed',
          },
        })
      },
    )
  }, [key, text, from, to])

  return { state: entry.key === key ? entry.state : IDLE, run }
}
