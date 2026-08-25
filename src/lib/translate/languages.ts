/** Lista corta y curada: la intersección de lo que las dos vías hacen bien.
 *  Ampliarla es añadir una línea. */
export const LANGUAGES = [
  { code: 'es', label: 'Español' },
  { code: 'en', label: 'Inglés' },
  { code: 'fr', label: 'Francés' },
  { code: 'de', label: 'Alemán' },
  { code: 'it', label: 'Italiano' },
  { code: 'pt', label: 'Portugués' },
  { code: 'ca', label: 'Catalán' },
  { code: 'nl', label: 'Neerlandés' },
  { code: 'ru', label: 'Ruso' },
  { code: 'ja', label: 'Japonés' },
  { code: 'zh', label: 'Chino' },
  { code: 'ko', label: 'Coreano' },
  { code: 'ar', label: 'Árabe' },
  { code: 'tr', label: 'Turco' },
  { code: 'pl', label: 'Polaco' },
  { code: 'sv', label: 'Sueco' },
] as const

export type LangCode = (typeof LANGUAGES)[number]['code']

export function isLangCode(value: unknown): value is LangCode {
  return LANGUAGES.some((language) => language.code === value)
}

export function labelOf(code: LangCode): string {
  return LANGUAGES.find((language) => language.code === code)?.label ?? code
}
