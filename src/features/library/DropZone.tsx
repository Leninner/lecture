import { useRef } from 'react'

interface DropZoneProps {
  dragging: boolean
  onFiles: (files: File[]) => void
  /** Sin documentos la zona respira más y añade la nota de privacidad. */
  standalone: boolean
}

export function DropZone({ dragging, onFiles, standalone }: DropZoneProps) {
  const input = useRef<HTMLInputElement>(null)

  return (
    <div className="flex flex-col items-center">
      <button
        type="button"
        onClick={() => input.current?.click()}
        className={`flex w-full flex-col items-center justify-center gap-3.5 rounded-[16px] border-[1.5px] border-dashed px-6 text-center transition-[background-color,border-color,transform] duration-200 ease-out ${
          standalone ? 'h-[280px]' : 'h-[220px]'
        } ${
          dragging
            ? 'scale-[1.005] border-accent bg-accent-soft'
            : 'border-outline bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.03)] hover:border-ink-dim'
        }`}
      >
        <span className="relative block h-14 w-[46px] rounded-md border border-hairline bg-inset">
          <span className="absolute top-3.5 right-2.5 left-2.5 h-[3px] rounded-full bg-line" />
          <span className="absolute top-[23px] right-4 left-2.5 h-[3px] rounded-full bg-line" />
          <span
            className="absolute top-8 right-3 left-2.5 h-[3px] rounded-full"
            style={{ background: 'var(--hl-1)' }}
          />
        </span>

        <span className="text-display font-[650]">
          {dragging ? 'Suelta para añadirlo' : 'Arrastra tu PDF aquí'}
        </span>
        <span className="text-body text-ink-3">
          o <span className="font-[550] text-accent-ink">selecciona un archivo</span>
        </span>
      </button>

      {standalone ? (
        <p className="mt-5 max-w-[420px] text-center text-meta leading-relaxed text-ink-4">
          El archivo se queda en este navegador. No se sube a ningún sitio y no hace falta cuenta.
        </p>
      ) : null}

      <input
        ref={input}
        type="file"
        accept="application/pdf,.pdf"
        multiple
        className="sr-only"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? [])
          event.target.value = ''
          if (files.length > 0) onFiles(files)
        }}
      />
    </div>
  )
}
