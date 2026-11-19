import type { SVGProps } from 'react'

function Glyph({ children, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {children}
    </svg>
  )
}

export const SunIcon = (p: SVGProps<SVGSVGElement>) => (
  <Glyph {...p}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4" />
  </Glyph>
)

export const MoonIcon = (p: SVGProps<SVGSVGElement>) => (
  <Glyph {...p}>
    <path d="M20 13.4A8 8 0 1 1 10.6 4a6.5 6.5 0 0 0 9.4 9.4Z" />
  </Glyph>
)

export const ContrastIcon = (p: SVGProps<SVGSVGElement>) => (
  <Glyph {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 3.5a8.5 8.5 0 0 1 0 17Z" fill="currentColor" stroke="none" />
  </Glyph>
)

export const PlusIcon = (p: SVGProps<SVGSVGElement>) => (
  <Glyph {...p}>
    <path d="M12 5v14M5 12h14" />
  </Glyph>
)

export const CloseIcon = (p: SVGProps<SVGSVGElement>) => (
  <Glyph {...p}>
    <path d="M6 6l12 12M18 6L6 18" />
  </Glyph>
)

export const LockIcon = (p: SVGProps<SVGSVGElement>) => (
  <Glyph {...p}>
    <rect x="4.5" y="10.5" width="15" height="9.5" rx="2.5" />
    <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
  </Glyph>
)

export const AlertIcon = (p: SVGProps<SVGSVGElement>) => (
  <Glyph {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5v5.5M12 16.2v.3" />
  </Glyph>
)

export const ArrowRightIcon = (p: SVGProps<SVGSVGElement>) => (
  <Glyph {...p}>
    <path d="M5 12h13M13 6.5 18.5 12 13 17.5" />
  </Glyph>
)

/** Hoja de papel con renglones: la usan el estado vacío y la portada ausente. */
export const PageIcon = (p: SVGProps<SVGSVGElement>) => (
  <Glyph {...p}>
    <path d="M6 3.5h7.5L18 8v12.5H6z" />
    <path d="M13.5 3.5V8H18" />
    <path d="M8.75 12h6.5M8.75 15h6.5M8.75 18h4" strokeWidth={1.3} />
  </Glyph>
)

/** Panel lateral: el marco con la columna izquierda ocupada. */
export const PanelIcon = (p: SVGProps<SVGSVGElement>) => (
  <Glyph {...p}>
    <rect x="3.5" y="4.5" width="17" height="15" rx="3" />
    <path d="M9.5 4.5v15" />
    <path d="M3.5 4.5h6v15h-6z" fill="currentColor" fillOpacity="0.16" stroke="none" />
  </Glyph>
)

export const SearchIcon = (p: SVGProps<SVGSVGElement>) => (
  <Glyph {...p}>
    <circle cx="11" cy="11" r="6.2" />
    <path d="m15.6 15.6 4 4" />
  </Glyph>
)

export const MinusIcon = (p: SVGProps<SVGSVGElement>) => (
  <Glyph {...p}>
    <path d="M5 12h14" />
  </Glyph>
)

export const ArrowLeftIcon = (p: SVGProps<SVGSVGElement>) => (
  <Glyph {...p}>
    <path d="M19 12H6M11 5.5 5.5 12 11 18.5" />
  </Glyph>
)

export const ChevronUpIcon = (p: SVGProps<SVGSVGElement>) => (
  <Glyph {...p}>
    <path d="m6.5 14.5 5.5-5.5 5.5 5.5" />
  </Glyph>
)

export const ChevronDownIcon = (p: SVGProps<SVGSVGElement>) => (
  <Glyph {...p}>
    <path d="m6.5 9.5 5.5 5.5 5.5-5.5" />
  </Glyph>
)

/** Índice: renglones con marcadores, para distinguirlo de las miniaturas. */
export const OutlineIcon = (p: SVGProps<SVGSVGElement>) => (
  <Glyph {...p}>
    <path d="M9 6.5h11M9 12h11M9 17.5h7" />
    <path d="M4.5 6.5h.01M4.5 12h.01M4.5 17.5h.01" strokeWidth={2.2} />
  </Glyph>
)

/** Rotulador: el toggle del panel de anotaciones y el modo área. */
export const MarkerIcon = (p: SVGProps<SVGSVGElement>) => (
  <Glyph {...p}>
    <path d="M15.5 4.5 19.5 8.5 10 18H6v-4z" />
    <path d="M4 21h16" strokeWidth={2} />
  </Glyph>
)

export const NoteIcon = (p: SVGProps<SVGSVGElement>) => (
  <Glyph {...p}>
    <path d="M16.5 4.5 19.5 7.5 9 18l-4 1 1-4z" />
  </Glyph>
)

export const CopyIcon = (p: SVGProps<SVGSVGElement>) => (
  <Glyph {...p}>
    <rect x="9" y="9" width="11" height="11" rx="2.5" />
    <path d="M15 6.5A2.5 2.5 0 0 0 12.5 4h-6A2.5 2.5 0 0 0 4 6.5v6A2.5 2.5 0 0 0 6.5 15" />
  </Glyph>
)

export const TranslateIcon = (p: SVGProps<SVGSVGElement>) => (
  <Glyph {...p}>
    <path d="M3.5 6h8" />
    <path d="M7.5 4.2v1.8c0 3.6-1.7 6.6-4 8" />
    <path d="M5 10.6c1.2 2.2 3.1 3.7 5.4 4.3" />
    <path d="m12.8 20 4.1-9 4.1 9" />
    <path d="M14.3 16.8h5.2" />
  </Glyph>
)

export const SpeakerIcon = (p: SVGProps<SVGSVGElement>) => (
  <Glyph {...p}>
    <path d="M4 9.5h3l4.5-4v13l-4.5-4H4z" />
    <path d="M15.5 9a4 4 0 0 1 0 6" />
    <path d="M18 6.5a7.5 7.5 0 0 1 0 11" />
  </Glyph>
)

export const StopIcon = (p: SVGProps<SVGSVGElement>) => (
  <Glyph {...p}>
    <rect x="7" y="7" width="10" height="10" rx="1.5" />
  </Glyph>
)

export const CheckIcon = (p: SVGProps<SVGSVGElement>) => (
  <Glyph {...p}>
    <path d="m5 12.5 4.5 4.5L19 7" />
  </Glyph>
)

export const TrashIcon = (p: SVGProps<SVGSVGElement>) => (
  <Glyph {...p}>
    <path d="M4.5 6.5h15M9.5 6.5V4.8A1.3 1.3 0 0 1 10.8 3.5h2.4a1.3 1.3 0 0 1 1.3 1.3v1.7" />
    <path d="M6.5 6.5 7.4 19a1.6 1.6 0 0 0 1.6 1.5h6a1.6 1.6 0 0 0 1.6-1.5l.9-12.5" />
  </Glyph>
)

/** Aviso de anotación sin anclaje: se pinta donde estaba, en gris. */
export const UnlinkIcon = (p: SVGProps<SVGSVGElement>) => (
  <Glyph {...p}>
    <path d="M10 14 7.5 16.5a3.5 3.5 0 0 1-5-5L5 9" />
    <path d="M14 10l2.5-2.5a3.5 3.5 0 0 1 5 5L19 15" />
    <path d="M4 4l16 16" />
  </Glyph>
)

export const SettingsIcon = (p: SVGProps<SVGSVGElement>) => (
  <Glyph {...p}>
    <path d="M4 7.5h8.5M17.5 7.5H20M4 16.5h2.5M11.5 16.5H20" />
    <circle cx="15" cy="7.5" r="2.3" />
    <circle cx="9" cy="16.5" r="2.3" />
  </Glyph>
)

export const DownloadIcon = (p: SVGProps<SVGSVGElement>) => (
  <Glyph {...p}>
    <path d="M12 3.5v11M7.5 10.5 12 15l4.5-4.5" />
    <path d="M4.5 17v1.5A2 2 0 0 0 6.5 20.5h11a2 2 0 0 0 2-2V17" />
  </Glyph>
)

export const UploadIcon = (p: SVGProps<SVGSVGElement>) => (
  <Glyph {...p}>
    <path d="M12 15.5v-11M7.5 8.5 12 4l4.5 4.5" />
    <path d="M4.5 17v1.5A2 2 0 0 0 6.5 20.5h11a2 2 0 0 0 2-2V17" />
  </Glyph>
)

export const RefreshIcon = (p: SVGProps<SVGSVGElement>) => (
  <Glyph {...p}>
    <path d="M20 12a8 8 0 1 1-2.6-5.9" />
    <path d="M20 4v4.5h-4.5" />
  </Glyph>
)

/** Prefijo de comando en la paleta: la tecla ⌘ dibujada. */
export const CommandIcon = (p: SVGProps<SVGSVGElement>) => (
  <Glyph {...p}>
    <path d="M9 9h6v6H9z" />
    <path d="M9 9V7a2 2 0 1 0-2 2h2ZM15 9V7a2 2 0 1 1 2 2h-2ZM9 15v2a2 2 0 1 1-2-2h2ZM15 15v2a2 2 0 1 0 2-2h-2Z" />
  </Glyph>
)

export const StarIcon = (p: SVGProps<SVGSVGElement>) => (
  <Glyph {...p}>
    <path d="M12 4.6l2.3 4.85 5.2.72-3.8 3.73.92 5.25L12 16.68 7.38 19.15l.92-5.25L4.5 10.17l5.2-.72Z" />
  </Glyph>
)

export const BooksIcon = (p: SVGProps<SVGSVGElement>) => (
  <Glyph {...p}>
    <path d="M4.5 5.8A1.8 1.8 0 0 1 6.3 4H9.2v16H6.3a1.8 1.8 0 0 1-1.8-1.8Z" />
    <path d="M9.2 4h4.5a1.8 1.8 0 0 1 1.8 1.8v12.4a1.8 1.8 0 0 1-1.8 1.8H9.2" />
    <path d="M18.1 6.4l1.6.42a1.3 1.3 0 0 1 .93 1.58L18.6 19.2" />
  </Glyph>
)

export const ReadingIcon = (p: SVGProps<SVGSVGElement>) => (
  <Glyph {...p}>
    <path d="M12 7.2S10 5.4 6.6 5.4H4.2v12.4h2.4c3.4 0 5.4 1.8 5.4 1.8" />
    <path d="M12 7.2s2-1.8 5.4-1.8h2.4v12.4h-2.4c-3.4 0-5.4 1.8-5.4 1.8" />
    <path d="M12 7.2v12.4" />
  </Glyph>
)

export const GridIcon = (p: SVGProps<SVGSVGElement>) => (
  <Glyph {...p}>
    <rect x="4" y="4" width="7" height="7" rx="2" />
    <rect x="13" y="4" width="7" height="7" rx="2" />
    <rect x="4" y="13" width="7" height="7" rx="2" />
    <rect x="13" y="13" width="7" height="7" rx="2" />
  </Glyph>
)

export const ListIcon = (p: SVGProps<SVGSVGElement>) => (
  <Glyph {...p}>
    <path d="M8.5 6.5H20M8.5 12H20M8.5 17.5H20M4.5 6.5h.01M4.5 12h.01M4.5 17.5h.01" />
  </Glyph>
)

export const ChevronRightIcon = (p: SVGProps<SVGSVGElement>) => (
  <Glyph {...p}>
    <path d="M9.5 6l6 6-6 6" />
  </Glyph>
)

export const DragIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false" {...p}>
    <circle cx="9" cy="6" r="1.4" />
    <circle cx="15" cy="6" r="1.4" />
    <circle cx="9" cy="12" r="1.4" />
    <circle cx="15" cy="12" r="1.4" />
    <circle cx="9" cy="18" r="1.4" />
    <circle cx="15" cy="18" r="1.4" />
  </svg>
)

export const MoreIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false" {...p}>
    <circle cx="6.4" cy="12" r="1.3" />
    <circle cx="12" cy="12" r="1.3" />
    <circle cx="17.6" cy="12" r="1.3" />
  </svg>
)

export const InfoIcon = (p: SVGProps<SVGSVGElement>) => (
  <Glyph {...p}>
    <circle cx="12" cy="12" r="8.4" />
    <path d="M12 11v5.2M12 7.9h.01" />
  </Glyph>
)

export const HandIcon = (p: SVGProps<SVGSVGElement>) => (
  <Glyph {...p}>
    <path d="M8 12.5V6a1.5 1.5 0 0 1 3 0v5M11 11V4.5a1.5 1.5 0 0 1 3 0V11M14 11V6a1.5 1.5 0 0 1 3 0v6.5" />
    <path d="M17 9.5a1.5 1.5 0 0 1 3 0V14a7 7 0 0 1-7 7h-1.2a6 6 0 0 1-4.6-2.2l-3-3.6a1.6 1.6 0 0 1 2.3-2.2L8 14.5" />
  </Glyph>
)
