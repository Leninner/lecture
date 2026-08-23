import { useEffect, useRef, useState } from 'react'
import { useReader } from '../../store/reader'

/** Página actual, editable para saltar. Mientras se escribe manda el campo;
 *  en cuanto suelta el foco vuelve a mandar el scroll. */
export function PageField() {
  const page = useReader((s) => s.page)
  const pageCount = useReader((s) => s.pageCount)
  const goToPage = useReader((s) => s.goToPage)
  const [draft, setDraft] = useState(String(page))
  const editing = useRef(false)

  useEffect(() => {
    if (!editing.current) setDraft(String(page))
  }, [page])

  const commit = () => {
    const value = Number.parseInt(draft, 10)
    if (Number.isFinite(value) && value >= 1 && value <= pageCount) goToPage(value)
    else setDraft(String(page))
  }

  return (
    <span className="flex items-center gap-1.5 text-meta text-ink-3">
      <input
        value={draft}
        inputMode="numeric"
        aria-label="Página actual"
        onFocus={(event) => {
          editing.current = true
          event.currentTarget.select()
        }}
        onChange={(event) => setDraft(event.target.value.replace(/\D/g, ''))}
        onBlur={() => {
          editing.current = false
          commit()
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur()
          if (event.key === 'Escape') {
            setDraft(String(page))
            event.currentTarget.blur()
          }
        }}
        className="tnum h-[26px] w-11 rounded-ctl bg-fill text-center text-meta font-semibold text-ink outline-none"
      />
      <span className="tnum">de {pageCount}</span>
    </span>
  )
}
