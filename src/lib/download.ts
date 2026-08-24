/** Nombre de archivo seguro a partir de un título: sin separadores de ruta ni
 *  caracteres que Windows rechaza, y sin puntos al final. */
export function safeFileName(title: string, extension: string): string {
  const clean = title
    .normalize('NFC')
    .replace(/[/\\?%*:|"<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\.+$/, '')
    .slice(0, 80)
  return `${clean || 'lecture-xi'}.${extension}`
}

/** Descarga un texto como archivo. Va por `blob:`, que no es una petición de
 *  red: la promesa de que nada sale del dispositivo se mantiene. */
export function saveText(fileName: string, text: string, mime: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: `${mime};charset=utf-8` }))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.style.display = 'none'
  document.body.append(link)
  link.click()
  link.remove()
  // Revocar en el mismo tick corta la descarga en algunos navegadores.
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
