import type { ReactNode } from 'react'
import { CheckIcon } from '../../components/icons'
import { signImage, type SignLabel } from '../../lib/gestures/signs'
import { lineOf, SAMPLE, TASKS, type TutorialProgress } from '../../lib/gestures/tutorial'

function Key({ k, size = 'md' }: { k: SignLabel; size?: 'sm' | 'md' }) {
  const box = size === 'sm' ? 'size-9' : 'size-12'
  return (
    <span className={`${box} relative block shrink-0 rounded-[12px] bg-white ring-1 ring-black/5`}>
      <img src={signImage(k)} alt="" className="size-full object-contain p-0.5" draggable={false} />
      <span className="absolute -top-1.5 -left-1.5 grid size-5 place-items-center rounded-full bg-accent font-mono text-[11px] font-strong text-white">
        {k}
      </span>
    </span>
  )
}

/** Una página en miniatura con renglones, para dibujar qué hace cada tecla. */
function MiniPage({ children }: { children: ReactNode }) {
  return (
    <div className="relative flex h-24 w-20 shrink-0 flex-col gap-1.5 overflow-hidden rounded-[10px] bg-white p-2.5 shadow-hair ring-1 ring-black/5">
      {Array.from({ length: 6 }, (_, i) => (
        <span key={i} className="h-1 rounded-full bg-black/10" style={{ width: `${[90, 75, 85, 60, 80, 70][i]}%` }} />
      ))}
      {children}
    </div>
  )
}

/** «nvim en un minuto»: los dos modos y qué letra hace qué, con dibujos. */
export function NvimIntro() {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <section className="flex flex-col gap-3 rounded-[18px] bg-surface p-4 ring-1 ring-hairline">
        <header className="flex items-baseline justify-between">
          <h3 className="text-lead font-strong">Normal</h3>
          <span className="text-meta text-ink-3">te mueves</span>
        </header>
        <div className="flex items-center gap-3">
          <MiniPage>
            <span className="absolute inset-x-1.5 top-[38px] h-2.5 rounded-[3px] bg-accent/25 ring-1 ring-accent" />
          </MiniPage>
          <div className="grid grid-cols-2 gap-x-3 gap-y-2.5 text-meta text-ink-2">
            <span className="flex items-center gap-2"><Key k="j" size="sm" />↓</span>
            <span className="flex items-center gap-2"><Key k="k" size="sm" />↑</span>
            <span className="flex items-center gap-2"><Key k="d" size="sm" />⇣ ½</span>
            <span className="flex items-center gap-2"><Key k="u" size="sm" />⇡ ½</span>
          </div>
        </div>
      </section>

      <section className="flex flex-col gap-3 rounded-[18px] bg-surface p-4 ring-1 ring-hairline">
        <header className="flex items-baseline justify-between">
          <h3 className="text-lead font-strong">Visual</h3>
          <span className="text-meta text-ink-3">eliges</span>
        </header>
        <div className="flex items-center gap-2 text-meta text-ink-2">
          <Key k="v" size="sm" />
          <span className="text-ink-4">→</span>
          <Key k="w" size="sm" />
          <Key k="b" size="sm" />
          <span className="text-ink-4">→</span>
          <Key k="m" size="sm" />
        </div>
        <p className="rounded-[10px] bg-sunken px-3 py-2 font-read text-[15px] leading-snug text-ink">
          El <span className="rounded-[3px] bg-accent/25 ring-1 ring-accent">invierno llegó</span> a la costa
        </p>
      </section>

      <p className="text-meta leading-relaxed text-ink-3 sm:col-span-2">
        En nvim cada tecla es una orden corta. <b className="font-semibold text-ink-2">V</b> empieza a elegir,{' '}
        <b className="font-semibold text-ink-2">W/B</b> saltan palabras, <b className="font-semibold text-ink-2">M</b>{' '}
        marca. <b className="font-semibold text-ink-2">V</b> otra vez o <kbd className="font-mono">Esc</kbd> cancela.
      </p>
    </div>
  )
}

/** El texto de ejemplo con lo que hacen las señas, y las misiones. */
export function NvimTutorial({ progress }: { progress: TutorialProgress }) {
  const { state } = progress
  const from = Math.min(state.anchor, state.head)
  const to = Math.max(state.anchor, state.head)
  let index = 0

  return (
    <div className="flex flex-col gap-4">
      <div
        className={`relative rounded-[18px] bg-sunken p-4 ring-1 transition-colors duration-200 ${
          state.mode === 'visual' ? 'ring-accent' : 'ring-hairline'
        }`}
      >
        <span
          className={`absolute -top-2.5 right-3 rounded-[5px] px-1.5 py-px font-mono text-eyebrow font-semibold ${
            state.mode === 'visual' ? 'bg-accent text-white' : 'bg-fill text-ink-3'
          }`}
        >
          {state.mode === 'visual' ? '-- VISUAL --' : 'NORMAL'}
        </span>
        <div className="flex flex-col gap-1 font-read text-[17px] leading-[1.6] text-ink" data-testid="tutorial-text">
          {SAMPLE.map((line, li) => (
            <p
              key={li}
              className={`relative rounded-[4px] pl-3 transition-colors duration-150 ${
                state.mode === 'normal' && li === state.line ? 'bg-accent/10' : ''
              }`}
            >
              {state.mode === 'normal' && li === state.line ? (
                <span className="absolute top-1 bottom-1 left-0 w-1 rounded-full bg-accent" />
              ) : null}
              {line.map((word, wi) => {
                const i = index++
                const selected = state.mode === 'visual' && i >= from && i <= to
                const marked = state.marked.some((m) => i >= m.from && i <= m.to)
                const isHead = state.mode === 'visual' && i === state.head
                return (
                  <span key={wi}>
                    <span
                      data-word={i}
                      className={`rounded-[3px] transition-colors duration-100 ${
                        selected ? 'bg-accent/25' : marked ? 'bg-hl-1' : ''
                      } ${isHead ? 'ring-1 ring-accent' : ''}`}
                    >
                      {word}
                    </span>
                    {wi < line.length - 1 ? ' ' : ''}
                  </span>
                )
              })}
            </p>
          ))}
        </div>
        <span className="sr-only">Renglón {lineOf(state.head) + 1}</span>
      </div>

      <ol className="flex flex-col gap-1.5">
        {TASKS.map((task, i) => {
          const done = i < progress.task
          const now = i === progress.task
          return (
            <li
              key={`${task.key}${i}`}
              aria-current={now ? 'step' : undefined}
              className={`flex items-center gap-3 rounded-[14px] px-2.5 py-1.5 transition-colors duration-150 ${
                now ? 'bg-accent-soft' : ''
              } ${done ? 'opacity-55' : ''}`}
            >
              <Key k={task.key} size="sm" />
              <span className={`flex-1 text-label ${now ? 'font-semibold text-ink' : 'text-ink-2'}`}>
                {task.text}
                {task.times > 1 ? (
                  <span className="text-ink-4">
                    {' '}
                    · {now ? progress.count : done ? task.times : 0}/{task.times}
                  </span>
                ) : null}
              </span>
              {done ? (
                <span className="grid size-5 place-items-center rounded-full bg-accent text-white">
                  <CheckIcon className="size-3" strokeWidth={2.4} />
                </span>
              ) : null}
            </li>
          )
        })}
      </ol>
    </div>
  )
}
