const bytesFmt = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 })
const percentFmt = new Intl.NumberFormat('es-ES', { style: 'percent', maximumFractionDigits: 0 })
const dayMonth = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short' })
const dayMonthYear = new Intl.DateTimeFormat('es-ES', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const units = ['kB', 'MB', 'GB', 'TB']
  let value = bytes / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
  }
  return `${bytesFmt.format(value >= 10 ? Math.round(value) : value)} ${units[unit]}`
}

export const formatPercent = (ratio: number): string => percentFmt.format(ratio)

const longDate = new Intl.DateTimeFormat('es-ES', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
})

/** «4 de marzo de 2026». Va en la cabecera de lo exportado. */
export const formatDate = (epoch: number): string => longDate.format(new Date(epoch))

const DAY = 86_400_000

/** «hoy» · «ayer» · «hace 3 días» · «4 mar» · «28 feb 2024» — como el design. */
export function formatWhen(epoch: number, now = Date.now()): string {
  const diff = now - epoch
  if (diff < 60_000) return 'ahora'

  const startOfToday = new Date(now).setHours(0, 0, 0, 0)
  const daysBack = Math.floor((startOfToday - new Date(epoch).setHours(0, 0, 0, 0)) / DAY)

  if (daysBack <= 0) return 'hoy'
  if (daysBack === 1) return 'ayer'
  if (daysBack < 7) return `hace ${daysBack} días`

  const date = new Date(epoch)
  const sameYear = date.getFullYear() === new Date(now).getFullYear()
  return (sameYear ? dayMonth : dayMonthYear).format(date).replace('.', '')
}

/** «12 páginas» / «1 página» */
export const formatPages = (n: number): string => `${n} ${n === 1 ? 'página' : 'páginas'}`

/** «1 nota» / «7 notas» */
export const formatNotes = (n: number): string => `${n} ${n === 1 ? 'nota' : 'notas'}`

/** Nombre de archivo sin extensión, como título de reserva. */
export function titleFromFileName(fileName: string): string {
  const withoutExt = fileName.replace(/\.pdf$/i, '').trim()
  if (!withoutExt) return 'Documento sin título'
  return withoutExt.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ')
}

const JUNK_TITLE = /^(microsoft word|microsoft powerpoint|untitled|sin t[ií]tulo)\b/i
const LOOKS_LIKE_FILE = /\.(docx?|pptx?|pages|indd|tex|pdf)$/i

/** Muchísimos PDFs traen /Title basura («Microsoft Word - informe.docx»).
 *  Cuando huele a eso, el nombre del archivo describe mejor el documento. */
export function pickTitle(metaTitle: string | null, fileName: string): string {
  const fallback = titleFromFileName(fileName)
  if (!metaTitle) return fallback
  const trimmed = metaTitle.trim()
  if (trimmed.length < 2) return fallback
  if (JUNK_TITLE.test(trimmed) || LOOKS_LIKE_FILE.test(trimmed)) return fallback
  return trimmed
}
