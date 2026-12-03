// The bar of drawing tools shown above the canvas while drawing.

import { useMemo } from 'react'
import type { StrokeTool } from '../generated/StrokeTool'
import type { MessageKey } from '../i18n'
import { currentPen, withPen, type DrawState, type DrawTool } from './pens'
import { LOOKS, outline, PALETTE, strokeOpacity, TOOLS } from './strokes'

/** A short wavy line with swelling pressure, to show what a tool does. */
const SAMPLE = Array.from({ length: 13 }, (_, i) => [4 + i * 2.6, 13 + Math.sin(i / 1.9) * 5, 0.25 + 0.75 * Math.sin((i / 12) * Math.PI)]).flat()

function Sample({ tool, color }: { tool: StrokeTool; color: string }) {
  // The icon shows the character of the tool, not its real width.
  const width = { pencil: 2, crayon: 4.5, pen: 3.2, fineliner: 1.4, brush: 6, marker: 7, airbrush: 7 }[tool]
  const d = useMemo(() => outline(SAMPLE, tool, width), [tool, width])
  const look = LOOKS[tool]
  const filter = look.texture === 'grain' ? 'url(#stk-grain)' : look.texture === 'coarse' ? 'url(#stk-coarse)' : look.texture === 'soft' ? 'url(#draw-soft)' : undefined
  return (
    <svg width="40" height="26" viewBox="0 0 40 26" aria-hidden="true">
      <path d={d} fill={color} fillOpacity={strokeOpacity({ tool, opacity: 1, points: SAMPLE })} filter={filter} />
    </svg>
  )
}

interface Props {
  state: DrawState
  onChange: (state: DrawState) => void
  onClose: () => void
  t: (key: MessageKey) => string
}

export function DrawBar({ state, onChange, onClose, t }: Props) {
  const pen = currentPen(state)
  const look = pen ? LOOKS[pen.tool] : null
  const pick = (tool: DrawTool) => onChange({ ...state, tool })
  const set = (change: { color?: string; width?: number; opacity?: number }) => onChange(withPen(state, change, PALETTE))
  const swatch = (color: string) => (
    <button
      key={color}
      type="button"
      className={`draw-swatch ${pen?.color.toLowerCase() === color.toLowerCase() ? 'on' : ''}`}
      style={{ background: color }}
      title={color}
      aria-label={`${t('draw.color')} ${color}`}
      aria-pressed={pen?.color.toLowerCase() === color.toLowerCase()}
      onClick={() => set({ color })}
    />
  )
  return (
    <div className="draw-bar overlay" role="toolbar" aria-label={t('draw.title')}>
      <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
        <filter id="draw-soft" x="-30%" y="-60%" width="160%" height="220%">
          <feGaussianBlur stdDeviation="1.8" />
        </filter>
      </svg>
      <div className="draw-row">
        {TOOLS.map((tool) => (
          <button key={tool} type="button" className={`draw-tool ${state.tool === tool ? 'on' : ''}`} aria-pressed={state.tool === tool} title={t(`draw.tool.${tool}.hint`)} onClick={() => pick(tool)}>
            <Sample tool={tool} color={state.pens[tool].color} />
            <span>{t(`draw.tool.${tool}`)}</span>
          </button>
        ))}
        <span className="draw-sep" />
        <button type="button" className={`draw-tool ${state.tool === 'eraser' ? 'on' : ''}`} aria-pressed={state.tool === 'eraser'} title={t('draw.tool.eraser.hint')} onClick={() => pick('eraser')}>
          <svg width="40" height="26" viewBox="0 0 40 26" aria-hidden="true">
            <path d="M14 20l-5-5a1.6 1.6 0 0 1 0-2.3L18.7 3a1.6 1.6 0 0 1 2.3 0l6 6a1.6 1.6 0 0 1 0 2.3L18 20zM13 9l8 8M12 20h18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>{t('draw.tool.eraser')}</span>
        </button>
        <button type="button" className="draw-close" title={t('draw.close')} aria-label={t('draw.close')} onClick={onClose}>
          ×
        </button>
      </div>
      {pen && look ? (
        <div className="draw-row draw-options">
          <div className="draw-colors" role="group" aria-label={t('draw.color')}>
            {PALETTE.map(swatch)}
            {state.recent.length > 0 && <span className="draw-sep" />}
            {state.recent.map(swatch)}
            <label className="draw-custom" title={t('draw.color.custom')}>
              <input type="color" value={pen.color} aria-label={t('draw.color.custom')} onChange={(e) => set({ color: e.target.value })} />
            </label>
          </div>
          <span className="draw-sep" />
          <div className="draw-widths" role="group" aria-label={t('draw.width')}>
            {look.widths.map((w, i) => (
              <button key={w} type="button" className={`draw-width ${pen.width === w ? 'on' : ''}`} aria-pressed={pen.width === w} title={`${t('draw.width')} ${w}`} aria-label={`${t('draw.width')} ${w}`} onClick={() => set({ width: w })}>
                <span style={{ width: 5 + i * 4, height: 5 + i * 4, background: pen.color }} />
              </button>
            ))}
            <input
              type="range"
              className="draw-slider"
              min={look.widths[0] / 2}
              max={look.widths[look.widths.length - 1] * 2}
              step={0.5}
              value={pen.width}
              aria-label={t('draw.width')}
              title={`${t('draw.width')} ${pen.width}`}
              onChange={(e) => set({ width: Number(e.target.value) })}
            />
          </div>
          <span className="draw-sep" />
          <label className="draw-opacity" title={t('draw.opacity')}>
            <span>{Math.round(pen.opacity * 100)} %</span>
            <input type="range" className="draw-slider" min={0.1} max={1} step={0.05} value={pen.opacity} aria-label={t('draw.opacity')} onChange={(e) => set({ opacity: Number(e.target.value) })} />
          </label>
        </div>
      ) : (
        <div className="draw-row draw-options draw-hint">{t('draw.eraser.note')}</div>
      )}
      <div className="draw-hint">{t('draw.hint')}</div>
    </div>
  )
}
