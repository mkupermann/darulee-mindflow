// A ruled note pad to write on with a pen: the handwritten note of a topic,
// and the handwriting inside a note file. It grows downward as the writing
// fills it. Same ink as on the canvas: pressure, tilt, smoothing, look ahead.

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { StrokeView } from '../canvas/StrokeLayer'
import type { Stroke } from '../generated/Stroke'
import type { StrokeTool } from '../generated/StrokeTool'
import type { MessageKey } from '../i18n'
import { predict, stabilizer, tiltOf, withTilt, type Stabilizer } from './ink'
import { PAD_LINE, PAD_WIDTH, padHeight } from './inkfile'
import { finishStroke, hasPressure, hitStroke, outline, simulatedPressure, strokeOpacity } from './strokes'

/** The pens of the pad: few, so choosing is quick. */
const PAD_PENS: { tool: StrokeTool; color: string; width: number; key: MessageKey; nib?: { angle: number; roundness: number } }[] = [
  { tool: 'pen', color: '#1a3a8f', width: 3.4, key: 'pad.pen.blue', nib: { angle: 35, roundness: 0.4 } },
  { tool: 'fineliner', color: '#202124', width: 2.4, key: 'pad.pen.black' },
  { tool: 'pen', color: '#d93025', width: 3.4, key: 'pad.pen.red', nib: { angle: 35, roundness: 0.4 } },
  { tool: 'pencil', color: '#3c4043', width: 3, key: 'pad.pen.pencil' },
  { tool: 'marker', color: '#fbbc04', width: 16, key: 'pad.pen.marker' },
]

interface Props {
  strokes: Stroke[]
  /** A stroke was written (pad coordinates). */
  onAdd: (stroke: Stroke) => void
  /** The eraser took these strokes away. */
  onErase: (ids: string[]) => void
  stabilizer: Stabilizer
  newId: () => string
  t: (key: MessageKey) => string
}

interface Writing {
  pointer: number
  world: number[]
  last: { x: number; y: number }
  pressure: number
  calm: ReturnType<typeof stabilizer>
}

export function HandPad({ strokes, onAdd, onErase, stabilizer: level, newId, t }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const preview = useRef<SVGPathElement>(null)
  const writing = useRef<Writing | null>(null)
  const erasing = useRef<{ pointer: number; hit: Set<string> } | null>(null)
  const penSeen = useRef(false)
  const [pen, setPen] = useState(0)
  const [eraser, setEraser] = useState(false)
  const [fading, setFading] = useState<Set<string>>(new Set())
  const [width, setWidth] = useState(400)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => setWidth(Math.max(160, el.clientWidth)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const scale = width / PAD_WIDTH
  const height = padHeight(strokes)
  const current = PAD_PENS[pen]

  const at = (e: { clientX: number; clientY: number }) => {
    const r = box.current!.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }
  const add = (w: Writing, ev: PointerEvent) => {
    const raw = at(ev)
    const s = w.calm ? { x: w.calm.x.filter(raw.x, ev.timeStamp), y: w.calm.y.filter(raw.y, ev.timeStamp) } : raw
    const dist = Math.hypot(s.x - w.last.x, s.y - w.last.y)
    if (w.world.length && dist < 0.5) return
    const p = hasPressure(ev.pointerType, ev.pressure) ? Math.max(0.02, Math.min(1, ev.pressure)) : simulatedPressure(w.pressure, dist)
    w.pressure = withTilt(current.tool, p, tiltOf(ev))
    w.last = s
    w.world.push(s.x / scale, s.y / scale, w.pressure)
  }
  const draw = (w: Writing, ahead: number[] = []) => {
    const pts = w.world.concat(ahead)
    preview.current?.setAttribute('d', outline(pts, current.tool, current.width, false, [false, false], current.nib))
    preview.current?.setAttribute('fill-opacity', String(strokeOpacity({ tool: current.tool, opacity: 1, points: pts })))
  }
  const eraseAt = (e: { clientX: number; clientY: number }) => {
    const er = erasing.current
    if (!er) return
    const p = at(e)
    const q = { x: p.x / scale, y: p.y / scale }
    for (const s of strokes) if (!er.hit.has(s.id) && hitStroke(s, q, 8 / scale)) er.hit.add(s.id)
    setFading(new Set(er.hit))
  }

  const down = (e: ReactPointerEvent) => {
    if (e.pointerType === 'pen') penSeen.current = true
    // With a pen in use, a finger or the palm scrolls instead of writing.
    if ((e.pointerType === 'touch' && penSeen.current) || e.button !== 0) return
    e.preventDefault()
    ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
    if (eraser) {
      erasing.current = { pointer: e.pointerId, hit: new Set() }
      eraseAt(e)
      return
    }
    const w: Writing = { pointer: e.pointerId, world: [], last: { x: -1e9, y: -1e9 }, pressure: 0.45, calm: stabilizer(level) }
    writing.current = w
    add(w, e.nativeEvent)
    draw(w)
  }
  const move = (e: ReactPointerEvent) => {
    if (erasing.current?.pointer === e.pointerId) return eraseAt(e)
    const w = writing.current
    if (!w || w.pointer !== e.pointerId) return
    const events = e.nativeEvent.getCoalescedEvents?.() ?? []
    for (const ev of events.length ? events : [e.nativeEvent]) add(w, ev)
    draw(w, predict(w.world, 14 / scale))
  }
  const up = (e: ReactPointerEvent) => {
    const er = erasing.current
    if (er && er.pointer === e.pointerId) {
      erasing.current = null
      if (er.hit.size) onErase([...er.hit])
      setFading(new Set())
      return
    }
    const w = writing.current
    if (!w || w.pointer !== e.pointerId) return
    writing.current = null
    preview.current?.setAttribute('d', '')
    if (!w.world.length || e.type === 'pointercancel') return
    const path = finishStroke(w.world, 0.25 / scale)
    onAdd({ id: newId(), tool: current.tool, color: current.color, width: current.width, opacity: 1, layer: null, origin: path.origin, points: path.points, cut_ends: [false, false], nib: current.nib ?? null })
  }

  return (
    <div className="hand-pad">
      <div className="hand-pad-tools" role="toolbar" aria-label={t('pad.tools')}>
        {PAD_PENS.map((p, i) => (
          <button key={i} type="button" className={`hand-pad-pen ${!eraser && pen === i ? 'on' : ''}`} aria-pressed={!eraser && pen === i} title={t(p.key)} aria-label={t(p.key)} onClick={() => { setPen(i); setEraser(false) }}>
            <span style={{ background: p.color, height: p.tool === 'marker' ? 8 : 4 }} />
          </button>
        ))}
        <button type="button" className={`mini ${eraser ? 'on' : ''}`} aria-pressed={eraser} onClick={() => setEraser((x) => !x)}>
          {t('pad.eraser')}
        </button>
        <span className="muted small">{t('pad.hint')}</span>
      </div>
      <div ref={box} className={`hand-pad-paper ${eraser ? 'erasing' : ''}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <svg width="100%" height={height * scale} viewBox={`0 0 ${PAD_WIDTH} ${height}`} preserveAspectRatio="xMinYMin meet">
          <rect width={PAD_WIDTH} height={height} fill="#ffffff" />
          {Array.from({ length: Math.floor(height / PAD_LINE) - 1 }, (_, i) => (
            <line key={i} x1={0} x2={PAD_WIDTH} y1={(i + 1) * PAD_LINE} y2={(i + 1) * PAD_LINE} stroke="#a9c4e2" strokeWidth={Math.max(0.6, 1 / scale)} />
          ))}
          <line x1={PAD_LINE * 2} x2={PAD_LINE * 2} y1={0} y2={height} stroke="#eba9a9" strokeWidth={Math.max(0.6, 1 / scale)} />
          {strokes.map((s) => (
            <StrokeView key={s.id} stroke={s} dx={s.origin.x} dy={s.origin.y} faded={fading.has(s.id)} selected={false} zoom={scale} />
          ))}
          <path ref={preview} fill={current.color} />
        </svg>
      </div>
    </div>
  )
}
