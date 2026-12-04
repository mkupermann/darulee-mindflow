// The zoom writing window: a strip at the bottom that shows a small part of a
// page enlarged. Writing large in the strip puts small, tidy handwriting on
// the page. When the writing reaches the right part of the strip, the window
// moves on; at the end of a line it starts the next one.

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import type { Pen } from '../canvas/Canvas'
import { PageLines } from '../canvas/NodeView'
import { StrokeView } from '../canvas/StrokeLayer'
import type { Node } from '../generated/Node'
import type { MessageKey } from '../i18n'
import { predict, stabilizer, tiltOf, withTilt, type Stabilizer } from './ink'
import { finishStroke, hasPressure, outline, simulatedPressure, strokeOpacity } from './strokes'
import { ADVANCE_AT, advance, firstBox, newLine, pageRect, step, STRIP_HEIGHT, type ZoomBox } from './zoombox'

interface Props {
  page: Node
  box: ZoomBox
  onBox: (box: ZoomBox) => void
  pen: Pen | null
  stabilizer: Stabilizer
  /** A stroke written in the window, in sheet coordinates. */
  onInk: (path: { origin: { x: number; y: number }; points: number[] }) => void
  /** Handwriting of the page waiting for the core (relative to its centre). */
  pending: Node['ink']
  onClose: () => void
  t: (key: MessageKey) => string
}

interface Writing {
  pointer: number
  world: number[]
  last: { x: number; y: number }
  pressure: number
  calm: ReturnType<typeof stabilizer>
  right: number
}

export function ZoomWriter({ page, box, onBox, pen, stabilizer: level, onInk, pending, onClose, t }: Props) {
  const stripRef = useRef<HTMLDivElement>(null)
  const previewRef = useRef<SVGPathElement>(null)
  const writing = useRef<Writing | null>(null)
  const penSeen = useRef(false)
  const [width, setWidth] = useState(800)
  useEffect(() => {
    const el = stripRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setWidth(Math.max(200, el.clientWidth)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const scale = width / box.w
  const h = STRIP_HEIGHT / scale
  const r = pageRect(page)
  const ink = pending.length ? [...page.ink, ...pending.filter((p) => !page.ink.some((s) => s.id === p.id))] : page.ink

  const toWorld = (e: { clientX: number; clientY: number }) => {
    const rect = stripRef.current!.getBoundingClientRect()
    return { sx: e.clientX - rect.left, sy: e.clientY - rect.top }
  }
  const add = (w: Writing, ev: PointerEvent) => {
    if (!pen) return
    const raw = toWorld(ev)
    const s = w.calm ? { x: w.calm.x.filter(raw.sx, ev.timeStamp), y: w.calm.y.filter(raw.sy, ev.timeStamp) } : { x: raw.sx, y: raw.sy }
    const dist = Math.hypot(s.x - w.last.x, s.y - w.last.y)
    if (w.world.length && dist < 0.5) return
    const p = hasPressure(ev.pointerType, ev.pressure) ? Math.max(0.02, Math.min(1, ev.pressure)) : simulatedPressure(w.pressure, dist)
    w.pressure = withTilt(pen.tool, p, tiltOf(ev))
    w.last = s
    const x = box.x + s.x / scale
    w.right = Math.max(w.right, x)
    w.world.push(x, box.y + s.y / scale, w.pressure)
  }
  const preview = (w: Writing, ahead: number[] = []) => {
    if (!pen || !previewRef.current) return
    const pts = w.world.concat(ahead)
    previewRef.current.setAttribute('d', outline(pts, pen.tool, pen.width, false, [false, false], pen.nib))
    previewRef.current.setAttribute('fill-opacity', String(strokeOpacity({ tool: pen.tool, opacity: pen.opacity, points: pts })))
  }

  const down = (e: ReactPointerEvent) => {
    if (e.pointerType === 'pen') penSeen.current = true
    // With a pen in use, a finger or the palm does not write.
    if (!pen || (e.pointerType === 'touch' && penSeen.current) || e.button !== 0) return
    e.preventDefault()
    ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
    const w: Writing = { pointer: e.pointerId, world: [], last: { x: -1e9, y: -1e9 }, pressure: 0.45, calm: stabilizer(level), right: -Infinity }
    writing.current = w
    add(w, e.nativeEvent)
    preview(w)
  }
  const move = (e: ReactPointerEvent) => {
    const w = writing.current
    if (!w || w.pointer !== e.pointerId) return
    const events = e.nativeEvent.getCoalescedEvents?.() ?? []
    for (const ev of events.length ? events : [e.nativeEvent]) add(w, ev)
    preview(w, predict(w.world, 14 / scale))
  }
  const up = (e: ReactPointerEvent) => {
    const w = writing.current
    if (!w || w.pointer !== e.pointerId) return
    writing.current = null
    previewRef.current?.setAttribute('d', '')
    if (!w.world.length || e.type === 'pointercancel') return
    onInk(finishStroke(w.world, 0.25 / scale))
    const next = advance(box, w.right, page, width)
    if (next !== box) onBox(next)
  }

  return (
    <div className="zoom-writer overlay" role="region" aria-label={t('zoomWriter.title')}>
      <div className="zoom-writer-bar">
        <strong>{t('zoomWriter.title')}</strong>
        <span className="draw-hint">{t('zoomWriter.hint')}</span>
        <span className="spacer" />
        <button type="button" className="mini" title={t('zoomWriter.back')} aria-label={t('zoomWriter.back')} onClick={() => onBox(step(box, -1, page, width))}>
          ←
        </button>
        <button type="button" className="mini" title={t('zoomWriter.forward')} aria-label={t('zoomWriter.forward')} onClick={() => onBox(step(box, 1, page, width))}>
          →
        </button>
        <button type="button" className="mini" onClick={() => onBox(newLine(box, page, width))}>
          ↵ {t('zoomWriter.newLine')}
        </button>
        <button type="button" className="mini" onClick={() => onBox(firstBox(page, width))}>
          {t('zoomWriter.top')}
        </button>
        <button type="button" className="draw-close" title={t('zoomWriter.close')} aria-label={t('zoomWriter.close')} onClick={onClose}>
          ×
        </button>
      </div>
      <div ref={stripRef} className="zoom-writer-strip" style={{ height: STRIP_HEIGHT }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <svg width="100%" height={STRIP_HEIGHT} viewBox={`${box.x} ${box.y} ${box.w} ${h}`} preserveAspectRatio="xMinYMin meet">
          <rect x={r.x} y={r.y} width={r.w} height={r.h} fill="#ffffff" />
          {page.page && (
            <g transform={`translate(${r.x},${r.y})`}>
              <PageLines page={page.page} w={r.w} h={r.h} id="zoomwriter" zoom={scale} />
            </g>
          )}
          <g transform={`translate(${page.position.x},${page.position.y})`}>
            {ink.map((s) => (
              <StrokeView key={s.id} stroke={s} dx={s.origin.x} dy={s.origin.y} faded={false} selected={false} zoom={scale} />
            ))}
          </g>
          {pen && <path ref={previewRef} fill={pen.color} />}
          {/* Where the window moves on. */}
          <line x1={box.x + box.w * ADVANCE_AT} x2={box.x + box.w * ADVANCE_AT} y1={box.y} y2={box.y + h} stroke="#1a73e8" strokeOpacity={0.25} strokeWidth={1 / scale} strokeDasharray={`${4 / scale} ${4 / scale}`} />
        </svg>
      </div>
    </div>
  )
}
