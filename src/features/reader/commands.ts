import { exportDocument } from '../../lib/backup'
import { useAnnotations } from '../../store/annotations'
import { type Command, usePalette } from '../../store/palette'
import { useReader } from '../../store/reader'

/** Comandos del lector para la paleta. Viven aquí y no en la paleta a
 *  propósito: el shell no puede importar el store del lector sin arrastrar
 *  pdf.js con él, y entonces la biblioteca dejaría de abrir al instante. */
export function readerCommands(query: string): Command[] {
  const reader = useReader.getState()
  const notes = useAnnotations.getState()
  const { docId } = reader
  if (!docId || reader.status !== 'ready') return []

  const close = (run: () => void) => () => {
    usePalette.getState().toggle(false)
    run()
  }

  const list: Command[] = []

  // Escribir un número dentro del lector es querer ir a esa página.
  const page = Number.parseInt(query.trim(), 10)
  if (/^\d+$/.test(query.trim()) && page >= 1 && page <= reader.pageCount) {
    list.push({
      id: 'page',
      label: `Ir a la página ${page}`,
      group: 'Lector',
      hint: `de ${reader.pageCount}`,
      run: close(() => reader.goToPage(page)),
    })
  }

  list.push(
    {
      id: 'find',
      label: 'Buscar en el documento',
      group: 'Lector',
      hint: '⌘F',
      run: close(() => reader.openSearch(true)),
    },
    {
      id: 'sidebar',
      label: 'Panel lateral',
      group: 'Lector',
      hint: '⌘\\',
      run: close(() => reader.toggleSidebar()),
    },
    {
      id: 'notes',
      label: 'Anotaciones',
      group: 'Lector',
      hint: '⌘J',
      run: close(() => notes.togglePanel()),
    },
    {
      id: 'export-md',
      label: 'Exportar este documento a Markdown',
      group: 'Lector',
      run: close(() => void exportDocument(docId, 'markdown')),
    },
    {
      id: 'export-json',
      label: 'Exportar este documento a JSON',
      group: 'Lector',
      run: close(() => void exportDocument(docId, 'json')),
    },
  )

  return list
}
