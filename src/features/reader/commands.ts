import { exportDocument } from '../../lib/backup'
import { useAnnotations } from '../../store/annotations'
import { AID_OPTIONS, useCursorPrefs } from '../../store/cursor'
import { useGestures } from '../../store/gestures'
import { LAYOUT_OPTIONS, useLayoutPref } from '../../store/layout'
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

  // La disposición no cabe en la toolbar, que ya va soltando controles según
  // encoge la ventana. Aquí sí, y sin ocupar sitio permanente.
  for (const option of LAYOUT_OPTIONS) {
    list.push({
      id: `layout-${option.value}`,
      label: `Disposición: ${option.label.toLowerCase()}`,
      group: 'Lector',
      hint: useLayoutPref.getState().pref === option.value ? 'actual' : undefined,
      run: close(() => useLayoutPref.getState().setPref(option.value)),
    })
  }

  // Igual que la disposición: se cambia leyendo, sin salir del documento.
  const cursor = useCursorPrefs.getState()
  list.push({
    id: 'aid-toggle',
    label: cursor.aid === 'none' ? 'Encender la ayuda de lectura' : 'Apagar la ayuda de lectura',
    group: 'Lector',
    hint: 'L',
    run: close(() => useCursorPrefs.getState().toggleAid()),
  })
  for (const option of AID_OPTIONS) {
    if (option.value === 'none') continue
    list.push({
      id: `aid-${option.value}`,
      label: `Ayuda de lectura: ${option.label.toLowerCase()}`,
      group: 'Lector',
      hint: cursor.aid === option.value ? 'actual' : undefined,
      run: close(() => useCursorPrefs.getState().setPrefs({ aid: option.value })),
    })
  }

  list.push({
    id: 'gestures',
    label: useGestures.getState().active ? 'Apagar la lectura con señas' : 'Leer con señas',
    group: 'Lector',
    hint: 'G',
    run: close(() => useGestures.getState().toggle()),
  })

  list.push({
    id: 'signs-onboarding',
    label: 'Volver a grabar las señas',
    group: 'Lector',
    run: close(() => useGestures.getState().openOnboarding()),
  })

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
