// The bar of the time machine: a slider over the saved states and the steps
// of this session, play, compare with now, restore.

import type { MessageKey } from '../i18n'
import type { TimePoint } from './compare'

interface Props {
  points: TimePoint[]
  index: number
  onIndex: (i: number) => void
  playing: boolean
  onPlay: () => void
  compare: boolean
  onCompare: (on: boolean) => void
  /** Counts of the differences to now while comparing. */
  counts: { added: number; changed: number; moved: number; removed: number } | null
  onRestore: () => void
  onClose: () => void
  t: (key: MessageKey) => string
}

export function TimeMachine({ points, index, onIndex, playing, onPlay, compare, onCompare, counts, onRestore, onClose, t }: Props) {
  const point = points[index]
  const steps = points.filter((p) => p.kind === 'step').length
  const label = (() => {
    if (!point || point.kind === 'now') return t('time.now')
    if (point.kind === 'version') return `${t('time.saved')} ${new Date(point.savedAt).toLocaleString()}`
    const nth = steps - point.back + 1
    return `${t('time.step')} ${nth} / ${steps} · ${new Date(point.atMs).toLocaleTimeString()}`
  })()
  const atNow = !point || point.kind === 'now'
  return (
    <div className="time-bar overlay" role="toolbar" aria-label={t('time.title')}>
      <div className="time-row">
        <strong className="time-title">{t('time.title')}</strong>
        <button type="button" className="mini" onClick={onPlay} disabled={points.length < 2} aria-pressed={playing} title={t('time.playHint')}>
          {playing ? '❚❚' : '▶'} {playing ? t('time.pause') : t('time.play')}
        </button>
        <input
          type="range"
          className="time-slider"
          min={0}
          max={Math.max(0, points.length - 1)}
          step={1}
          value={index}
          aria-label={t('time.slider')}
          aria-valuetext={label}
          onChange={(e) => onIndex(Number(e.target.value))}
        />
        <span className="time-label" role="status">
          {label}
        </span>
      </div>
      <div className="time-row">
        <label className="time-compare">
          <input type="checkbox" checked={compare} disabled={atNow} onChange={(e) => onCompare(e.target.checked)} /> {t('time.compare')}
        </label>
        {compare && counts && !atNow && (
          <span className="time-legend">
            <i className="added" /> {counts.added} {t('time.added')} <i className="changed" /> {counts.changed} {t('time.changed')} <i className="moved" /> {counts.moved} {t('time.moved')} <i className="removed" /> {counts.removed} {t('time.removed')}
          </span>
        )}
        <span className="spacer" />
        <button type="button" className="mini" disabled={atNow} onClick={onRestore} title={t('time.restoreHint')}>
          {t('time.restore')}
        </button>
        <button type="button" className="mini" onClick={onClose}>
          {t('time.close')}
        </button>
      </div>
      {points.length < 2 && <p className="draw-hint">{t('time.empty')}</p>}
    </div>
  )
}
