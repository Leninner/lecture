import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { COARSE, useMediaQuery, WIDE } from '../../components/useMediaQuery'
import type { AnnotationRecord, NormRect } from '../../lib/db'
import type { PageSize } from '../../lib/pdf'
import { useAnnotations } from '../../store/annotations'
import { useReader } from '../../store/reader'
import type { TextRange } from './highlight'
import { TURN_MS } from './chrome'
import { buildLayout, GAP, type Layout, SHAPE, slotAt } from './layout'
import { PageView } from './PageView'
import { ReadingAids } from './ReadingAids'
import { useHandGestures } from './useHandGestures'
import { useTapZones } from './useTapZones'
import { useLayoutMode } from './useLayoutMode'
import { useNotes } from './useNotes'
import { useTouchSelect } from './useTouchSelect'

/** Un salto a una página la deja pegada al borde, pero no del todo. */
const INSET = 8
/** Huecos de más que se pintan a cada lado de lo que se ve. */
const OVERSCAN = 2
const FALLBACK: PageSize = { width: 612, height: 792 }
const NO_RANGES: TextRange[] = []
const NO_NOTES: AnnotationRecord[] = []
const NO_INSETS = { top: 0, bottom: 0 }

interface Padding {
  x: number
  top: number
  bottom: number
}

/** Márgenes del lienzo de lectura: en móvil el papel respira menos. Arriba y
 *  abajo se les suma el alto de las barras superpuestas, que en móvil flotan
 *  encima del papel: sin eso la primera página nacería debajo de la barra y la
 *  última moriría debajo del dock. */
const padding = (width: number, insets: { top: number; bottom: number }): Padding => {
  const base = width < 768 ? { x: 12, y: 16 } : { x: 24, y: 32 }
  return { x: base.x, top: base.y + insets.top, bottom: base.y + insets.bottom }
}

const samePadding = (a: Padding, b: Padding) =>
  a.x === b.x && a.top === b.top && a.bottom === b.bottom

export function PageList() {
  const pdf = useReader((s) => s.pdf)
  const pageCount = useReader((s) => s.pageCount)
  const sizes = useReader((s) => s.sizes)
  const baseSize = useReader((s) => s.baseSize)
  const scale = useReader((s) => s.scale)
  const scrollTo = useReader((s) => s.scrollTo)
  const setSpace = useReader((s) => s.setSpace)
  const setVisiblePage = useReader((s) => s.setVisiblePage)
  const notePageSize = useReader((s) => s.notePageSize)
  const matches = useReader((s) => s.search.matches)
  const currentMatch = useReader((s) => s.search.current)
  const docId = useReader((s) => s.docId)
  // Un PDF escaneado no tiene nada que seleccionar: ahí el arrastre dibuja.
  const area = useReader((s) => s.doc?.hasTextLayer === false)
  const notes = useNotes(docId)
  const selected = useAnnotations((s) => s.selected)
  const draft = useAnnotations((s) => s.draft)

  const mode = useLayoutMode()
  const shape = SHAPE[mode]
  const vertical = shape.axis === 'y'

  const scroller = useRef<HTMLDivElement>(null)
  const layoutRef = useRef<Layout | null>(null)
  // Como `layoutRef`: si el salto dependiera de ellos, cada medida que llega
  // volvería a tirar del scroll en vez de dejar seguir leyendo.
  const insetRef = useRef(0)
  const snapRef = useRef(false)
  /** Dónde se estaba leyendo, para no moverlo al cambiar la maquetación.
   *  `fraction` es contenido y escala con el zoom; `gap` es cromo —el hueco
   *  bajo la barra— y se mide en píxeles, porque una barra de 46 px mide 46 px
   *  a cualquier zoom. `index` es índice de hueco, no de página. */
  const anchor = useRef<{ index: number; fraction: number; gap: number } | null>(null)
  const frame = useRef(0)
  /** Fotograma de la hoja que está pasando ahora mismo, o 0 si no pasa
   *  ninguna. Un toque nuevo cancela el anterior en vez de correr los dos. */
  const turn = useRef(0)
  /** El `scroll-snap-type` que *debería* haber. Se guarda aquí y no se lee del
   *  DOM: `setScroll` lo apaga para asignar, y dos llamadas en el mismo frame
   *  —el ancla y el salto pueden coincidir— harían que la segunda guardase el
   *  «none» de la primera y lo dejase apagado para siempre. */
  const snapStyle = useRef('none')

  const measured = useReader((s) => s.insets)
  const wide = useMediaQuery(WIDE)
  const coarse = useMediaQuery(COARSE)
  // Pasar hoja con el dedo va con la disposición que hay en pantalla, no con
  // la que se pidió: «Auto» no es un modo, es el modo que toque, y si lo que
  // toca pagina se pagina igual. En continuo no, que ahí no hay «siguiente»
  // que valga. Con ratón nunca.
  const paging = coarse && mode !== 'flow'
  // En escritorio las barras están en el flujo y no tapan nada. El gate va
  // aquí y no en quien publica los insets porque `useMediaQuery` ya sabe la
  // respuesta en el primer render, y los insets solo llegan tras el primero.
  const insets = wide ? NO_INSETS : measured
  const [pad, setPad] = useState(() => padding(window.innerWidth, insets))
  // Área útil del scroller, sin las barras. Se siembra con la ventana por el
  // mismo motivo que los insets: los modos que encajan la necesitan ya en el
  // primer render, porque el salto a la página guardada se calcula contra ese
  // layout y unos huecos que crecieran después dejarían la página mal puesta.
  const [visible, setVisible] = useState(() => ({
    width: window.innerWidth,
    height: window.innerHeight - insets.top - insets.bottom,
  }))
  const [range, setRange] = useState({ from: 0, to: 0 })

  // Antes que el toque de las barras, y por eso en este orden: los dos
  // escuchan el mismo `pointerup` en el mismo elemento, y el toque tiene que
  // encontrarse el borrador ya abierto para saber que ese dedo no era suyo.
  // En un PDF escaneado no hay texto que marcar: ahí el arrastre dibuja.
  useTouchSelect(scroller, coarse && !area)
  useTapZones(scroller, !wide, paging)

  const layout = useMemo(
    () => buildLayout(mode, { pageCount, sizes, baseSize, scale, pad, visible }),
    [mode, pageCount, sizes, baseSize, scale, pad, visible],
  )

  // El snap se apaga solo al ampliar por encima del ajuste: mientras la página
  // cabe, encaja; a partir de ahí te mueves libre por la hoja.
  const fillMain = vertical ? visible.height : visible.width
  const snapping = shape.snap && fillMain > 0 && layout.slots.every((s) => s.size <= fillMain)

  useHandGestures(scroller, {
    enabled: Boolean(pdf),
    axis: layout.axis,
    snapping,
    insetTop: vertical ? insets.top : 0,
  })

  /** Coloca el scroll a mano, de un salto o pasando hoja.
   *
   *  El snap se apaga mientras dura y vuelve al terminar. Con `mandatory` el
   *  navegador re-encaja *cada* posición que se escriba, así que un salto
   *  directo pierde el destino y una animación se queda en la hoja de partida
   *  creyendo que ha llegado. Devolverlo no mueve nada, porque el destino es
   *  justo un punto de encaje.
   *
   *  Animar lo hacemos aquí y no con `behavior: 'smooth'` por lo que cuenta
   *  `TURN_MS`. Y si el papel se mueve por su cuenta a media hoja —un dedo que
   *  lo agarra— la animación se aparta: manda quien lo tiene. */
  const setScroll = useCallback(
    (el: HTMLElement, axis: 'y' | 'x', value: number, smooth = false) => {
      const to = Math.max(0, value)
      window.cancelAnimationFrame(turn.current)
      turn.current = 0

      const read = () => (axis === 'y' ? el.scrollTop : el.scrollLeft)
      const write = (at: number) => {
        if (axis === 'y') el.scrollTop = at
        else el.scrollLeft = at
      }
      const restore = () => {
        el.style.scrollSnapType = snapStyle.current
      }

      el.style.scrollSnapType = 'none'
      if (!smooth || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        write(to)
        window.requestAnimationFrame(restore)
        return
      }

      const from = read()
      const since = performance.now()
      // Lo último que escribimos, ya redondeado por el navegador: es contra
      // esto y no contra la cuenta ideal como se nota que ha entrado otro.
      let mine = from
      const step = () => {
        if (Math.abs(read() - mine) > 1) {
          turn.current = 0
          restore()
          return
        }
        const t = Math.min(1, (performance.now() - since) / TURN_MS)
        // Sale disparada y se posa: la frenada es lo que dice «hoja» en vez de
        // «se ha movido el scroll».
        write(from + (to - from) * (1 - (1 - t) ** 3))
        mine = read()
        if (t < 1) {
          turn.current = window.requestAnimationFrame(step)
          return
        }
        turn.current = 0
        restore()
      }
      turn.current = window.requestAnimationFrame(step)
    },
    [],
  )

  const measure = useCallback(() => {
    const el = scroller.current
    if (!el || layout.slots.length === 0) return
    const pos = vertical ? el.scrollTop : el.scrollLeft
    const view = vertical ? el.clientHeight : el.clientWidth
    const { slots } = layout

    const first = slotAt(slots, pos)
    const last = slotAt(slots, pos + view)
    setRange({
      from: Math.max(0, first - OVERSCAN),
      to: Math.min(slots.length - 1, last + OVERSCAN),
    })

    const gap = vertical ? insetRef.current : 0
    // En los modos que encajan la página actual es el hueco encajado, exacto.
    // En los continuos sigue siendo la que ocupa el primer tercio de la
    // ventana: es donde está mirando quien lee, no en el borde de arriba.
    const index = snapping ? slotAt(slots, pos + gap) : slotAt(slots, pos + view * 0.35)
    const slot = slots[index]
    // La fracción se mide desde debajo de la barra, no desde el borde del
    // scroller: así, al cambiar el zoom, lo que se queda quieto es lo que se
    // está viendo y no lo que la barra tapa.
    anchor.current = {
      index,
      fraction: ((pos + gap - (slot?.offset ?? 0)) / (slot?.size ?? 1)) || 0,
      gap,
    }
    // En un pliego manda la hoja izquierda.
    setVisiblePage((slot?.pages[0] ?? 0) + 1)
  }, [layout, vertical, snapping, setVisiblePage])

  const onScroll = useCallback(() => {
    if (frame.current) return
    frame.current = window.requestAnimationFrame(() => {
      frame.current = 0
      measure()
    })
  }, [measure])

  useEffect(
    () => () => {
      window.cancelAnimationFrame(frame.current)
      window.cancelAnimationFrame(turn.current)
    },
    [],
  )

  // El contenedor se lleva el foco al abrir: flechas, espacio, av pág e
  // inicio/fin son entonces el scroll nativo del navegador y no hay que
  // reimplementarlos.
  useEffect(() => {
    scroller.current?.focus({ preventScroll: true })
  }, [])

  // Entrar en un modo que encaja fija «Página»: es para lo que sirve el modo.
  // Con «Ancho» la hoja desbordaría, el snap se apagaría solo, y el modo no
  // haría nada.
  useEffect(() => {
    if (SHAPE[mode].snap) useReader.getState().setFit('page')
  }, [mode])

  // Tamaño disponible para una página: de ahí salen «Ancho» y «Página».
  useEffect(() => {
    const el = scroller.current
    if (!el) return
    let timer = 0
    const apply = () => {
      const next = padding(el.clientWidth, insets)
      setPad((current) => (samePadding(current, next) ? current : next))
      const box = {
        width: el.clientWidth,
        height: el.clientHeight - insets.top - insets.bottom,
      }
      setVisible((current) =>
        current.width === box.width && current.height === box.height ? current : box,
      )
      // El alto útil descuenta las barras: con «Página», que quepa significa
      // que quepa *entre* ellas, no debajo.
      setSpace(
        el.clientWidth - next.x * 2,
        el.clientHeight - next.top - next.bottom,
        shape.perSlot,
      )
    }
    apply()
    const observer = new ResizeObserver(() => {
      // Con retardo: redimensionar la ventana no debe repintar el lienzo en
      // cada fotograma del arrastre.
      window.clearTimeout(timer)
      timer = window.setTimeout(apply, 140)
    })
    observer.observe(el)
    return () => {
      window.clearTimeout(timer)
      observer.disconnect()
    }
  }, [setSpace, insets, shape.perSlot])

  // Cada vez que cambia la maquetación hay que recalcular qué se ve.
  useEffect(() => {
    measure()
  }, [measure])

  // Al cambiar el zoom (o al llegar las medidas de páginas lejanas) se
  // recoloca el scroll para que lo que se estaba leyendo no se mueva.
  useLayoutEffect(() => {
    const el = scroller.current
    const held = anchor.current
    if (!el || !held) return
    const slot = layout.slots[held.index]
    setScroll(
      el,
      layout.axis,
      (slot?.offset ?? 0) + held.fraction * (slot?.size ?? 0) - held.gap,
    )
  }, [layout, setScroll])

  useLayoutEffect(() => {
    layoutRef.current = layout
    insetRef.current = layout.axis === 'y' ? insets.top : 0
    snapRef.current = snapping
    snapStyle.current = snapping ? `${layout.axis} mandatory` : 'none'
  }, [layout, insets, snapping])

  useLayoutEffect(() => {
    const el = scroller.current
    const current = layoutRef.current
    if (!el || !scrollTo || !current) return
    const index = current.slotOf[scrollTo.page - 1] ?? 0
    const slot = current.slots[index]
    const gap = insetRef.current
    // El aire se deja bajo la barra, no bajo el borde del scroller: en móvil
    // la barra flota encima del papel. Y en un modo que encaja no se deja
    // aire ninguno, porque rompería el encaje.
    const air = snapRef.current ? 0 : INSET
    setScroll(el, current.axis, (slot?.offset ?? 0) - air - gap, scrollTo.smooth)
    anchor.current = { index, fraction: -air / (slot?.size ?? 1), gap }
  }, [scrollTo, setScroll])

  const rangesByPage = useMemo(() => {
    const map = new Map<number, TextRange[]>()
    matches.forEach((match, index) => {
      const list = map.get(match.page)
      const range: TextRange = { start: match.start, end: match.end, current: index === currentMatch }
      if (list) list.push(range)
      else map.set(match.page, [range])
    })
    return map
  }, [matches, currentMatch])

  const notesByPage = useMemo(() => {
    const map = new Map<number, AnnotationRecord[]>()
    for (const note of notes ?? NO_NOTES) {
      const list = map.get(note.page)
      if (list) list.push(note)
      else map.set(note.page, [note])
    }
    return map
  }, [notes])

  const byId = useMemo(
    () => new Map((notes ?? NO_NOTES).map((note) => [note.id, note])),
    [notes],
  )

  const onPick = useCallback(
    (id: string, box: DOMRect) => {
      const note = byId.get(id)
      if (!note) return
      const store = useAnnotations.getState()
      store.select(id)
      store.openDraft({ kind: 'edit', id, color: note.color, quote: note.quote, box })
    },
    [byId],
  )

  const onArea = useCallback((pageNumber: number, rect: NormRect, box: DOMRect) => {
    useAnnotations.getState().openDraft({ kind: 'area', page: pageNumber, rect, box })
  }, [])

  // `scroll-snap-stop: always` es lo que convierte un impulso en una hoja y no
  // en diez: sin él el navegador deja correr la inercia y encaja donde caiga,
  // que con un gesto medio rápido son diez páginas más allá. Solo donde hay
  // dedo y la disposición pagina: con ratón obligaría a un golpe de rueda por
  // página, y eso no lo ha pedido nadie.
  const snapClass = snapping ? (paging ? 'snap-start snap-always' : 'snap-start') : ''

  const pendingArea = draft?.kind === 'area' ? draft : null
  // Un poco más allá de lo que se pinta se dejan hojas en blanco: al bajar
  // deprisa se ve papel, no el fondo del lector.
  const firstSlot = Math.max(0, range.from - 4)
  const lastSlot = Math.min(layout.slots.length - 1, range.to + 4)
  const shown: number[] = []
  for (let i = firstSlot; i <= lastSlot; i++) shown.push(i)

  return (
    <div
      ref={scroller}
      onScroll={onScroll}
      tabIndex={-1}
      style={{
        scrollSnapType: snapping ? `${layout.axis} mandatory` : 'none',
        // El hueco encaja bajo la barra, no bajo el borde del scroller. En
        // horizontal no aplica: ahí el snap es lateral y las barras son
        // horizontales, así que no le estorban.
        scrollPaddingTop: vertical ? insets.top : undefined,
        scrollPaddingBottom: vertical ? insets.bottom : undefined,
      }}
      className="relative min-w-0 flex-1 overflow-auto bg-reader outline-none [scrollbar-gutter:stable]"
    >
      <div
        className="relative"
        style={
          vertical
            ? { height: layout.total, minWidth: '100%', width: layout.cross }
            : { width: layout.total, minHeight: '100%', height: layout.cross }
        }
      >
        {pdf
          ? shown.map((index) => {
              const slot = layout.slots[index]
              if (!slot) return null
              return (
                <div
                  key={index}
                  className={`absolute flex items-center justify-center ${
                    vertical ? 'inset-x-0' : 'inset-y-0'
                  } ${snapClass}`}
                  style={{
                    gap: GAP,
                    ...(vertical
                      ? { top: slot.offset, height: slot.size }
                      : { left: slot.offset, width: slot.size }),
                  }}
                >
                  {slot.pages.map((i) => (
                    <PageView
                      key={i}
                      pdf={pdf}
                      pageNumber={i + 1}
                      scale={scale}
                      size={sizes[i] ?? baseSize ?? FALLBACK}
                      active={index >= range.from && index <= range.to}
                      ranges={rangesByPage.get(i + 1) ?? NO_RANGES}
                      notes={notesByPage.get(i + 1) ?? NO_NOTES}
                      selected={selected}
                      pending={pendingArea?.page === i + 1 ? pendingArea.rect : null}
                      area={area}
                      onSize={notePageSize}
                      onPick={onPick}
                      onArea={onArea}
                    />
                  ))}
                </div>
              )
            })
          : null}
      </div>
      <ReadingAids scroller={scroller} bottomInset={vertical ? insets.bottom : 0} />
    </div>
  )
}
