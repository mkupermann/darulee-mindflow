import { useEffect, useRef, useState } from 'react'
import type { Grade } from '../generated/Grade'
import type { StudyCard } from '../generated/StudyCard'
import { t } from '../i18n'
import { Markdown } from '../knowledge/Markdown'

const GRADES: Grade[] = ['again', 'hard', 'good', 'easy']

interface Props {
  cards: StudyCard[]
  /** The card on screen changed, or its answer was revealed: the map follows. */
  onShow: (card: StudyCard | null, revealed: boolean) => void
  onRate: (card: StudyCard, grade: Grade) => Promise<unknown>
  onRecord: (card: StudyCard) => void
  recording: boolean
  onClose: () => void
}

/**
 * One card at a time, docked below the map so the map stays visible:
 * recall, reveal, rate. Forgotten cards come back at the end of the session.
 */
export function LearnSession({ cards, onShow, onRate, onRecord, recording, onClose }: Props) {
  const [queue, setQueue] = useState(cards)
  const [revealed, setRevealed] = useState(false)
  const [done, setDone] = useState(0)
  const [busy, setBusy] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const card = queue[0]
  const total = done + queue.length

  const shown = useRef(onShow)
  useEffect(() => {
    shown.current = onShow
  })
  useEffect(() => {
    shown.current(card ?? null, revealed)
  }, [card, revealed])
  useEffect(() => () => shown.current(null, false), [])
  useEffect(() => {
    box.current?.focus()
  }, [card])

  const rate = async (grade: Grade) => {
    if (!card || busy) return
    setBusy(true)
    await onRate(card, grade)
    setBusy(false)
    setRevealed(false)
    setDone((d) => d + (grade === 'again' ? 0 : 1))
    // Not known: ask again later in this session.
    setQueue((q) => (grade === 'again' ? [...q.slice(1), q[0]] : q.slice(1)))
  }

  return (
    <div
      ref={box}
      className="learn-session overlay"
      role="dialog"
      aria-label={t('learn.session')}
      tabIndex={-1}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Escape') return onClose()
        if ((e.target as HTMLElement).closest('button') && (e.key === ' ' || e.key === 'Enter')) return
        if (!card) return
        if (!revealed && (e.key === ' ' || e.key === 'Enter')) {
          e.preventDefault()
          setRevealed(true)
        } else if (revealed && ['1', '2', '3', '4'].includes(e.key)) {
          rate(GRADES[Number(e.key) - 1])
        }
      }}
    >
      <header>
        <span className="muted small">{card ? card.path : t('learn.session')}</span>
        <span className="spacer" />
        <span className="muted small" role="status">
          {done} / {total}
        </span>
        <button className="mini" onClick={onClose} aria-label={t('learn.end')} title={t('learn.end')}>
          ✕
        </button>
      </header>
      {card ? (
        <>
          <div className="learn-front">
            <Markdown source={card.front} />
          </div>
          {revealed ? (
            <>
              <div className="learn-back">
                <Markdown source={card.back} />
              </div>
              <div className="learn-grades">
                {GRADES.map((g, i) => (
                  <button key={g} className={`mini grade-${g}`} disabled={busy} onClick={() => rate(g)}>
                    <kbd>{i + 1}</kbd> {t(`learn.grade.${g}`)}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <div className="learn-grades">
              <button className="mini primary" onClick={() => setRevealed(true)}>
                {t('learn.reveal')} <kbd>␣</kbd>
              </button>
              <button className="mini" disabled={recording} onClick={() => onRecord(card)} title={t('learn.explainHint')}>
                <span className="rec-dot small" aria-hidden /> {t('learn.explain')}
              </button>
            </div>
          )}
        </>
      ) : (
        <div className="learn-done">
          <strong>{t('learn.finished')}</strong>
          <p className="muted small">{t('learn.finishedHint')}</p>
          <button className="mini primary" onClick={onClose}>
            {t('learn.end')}
          </button>
        </div>
      )}
    </div>
  )
}
