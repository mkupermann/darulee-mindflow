import { useEffect, useRef, useState } from 'react'
import { t } from '../i18n'
import { formatClock, type Recorder } from './record'

/** Shown while recording: what is recorded, for how long, and where it goes. */
export function RecordingBar({ recorder, target, onStop, onCancel }: { recorder: Recorder; target: string; onStop: () => void; onCancel: () => void }) {
  const [now, setNow] = useState(() => Date.now())
  const preview = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(timer)
  }, [])
  useEffect(() => {
    if (preview.current) preview.current.srcObject = recorder.stream
  }, [recorder])
  return (
    <div className="recording-bar" role="status" aria-label={t('record.active')}>
      {recorder.kind === 'video' && <video ref={preview} className="recording-preview" autoPlay muted playsInline />}
      <span className="rec-dot" aria-hidden />
      <span>
        {t(`record.${recorder.kind}`)} · <span className="rec-clock">{formatClock(now - recorder.startedAt)}</span>
      </span>
      <span className="muted small rec-target">→ {target}</span>
      <button className="mini primary" onClick={onStop}>
        {t('record.stop')}
      </button>
      <button className="mini" onClick={onCancel}>
        {t('record.discard')}
      </button>
    </div>
  )
}
