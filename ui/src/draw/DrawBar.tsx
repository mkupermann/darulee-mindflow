// The bar of drawing tools shown above the canvas while drawing.

import { STABILIZERS } from './ink'
import { useMemo } from 'react'
import type { Stroke } from '../generated/Stroke'
import type { StrokeTool } from '../generated/StrokeTool'
import type { MessageKey } from '../i18n'
import { currentPen, ERASER_SIZES, withPen, type DrawState, type DrawTool } from './pens'
import { SmoothRange } from './SmoothRange'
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
  /** The strokes picked with the selection tool. */
  selection: Stroke[]
  /** Changes colour, width or opacity of the selected strokes; `step` names a change that continues the one before. */
  onStyle: (change: { color?: string; width?: number; opacity?: number }, step?: string) => void
  onDeleteSelection: () => void
  /** Turns the selected strokes (or, without a selection, all open strokes) into topics and connections. */
  onStructure: () => void
  /** Puts a page to write on into the view. */
  onPage: () => void
  /** The zoom writing window is open; toggles it. */
  zoomOpen: boolean
  onToggleZoom: () => void
  layersOpen: boolean
  onToggleLayers: () => void
  /** Name of the layer new strokes go to. */
  layerName: string
  t: (key: MessageKey) => string
}

export function DrawBar({ state, onChange, onClose, selection, onStyle, onDeleteSelection, onStructure, onPage, zoomOpen, onToggleZoom, layersOpen, onToggleLayers, layerName, t }: Props) {
  const selecting = state.tool === 'select'
  // With the selection tool the controls show and change the selected strokes.
  const first = selecting ? (selection[0] ?? null) : null
  const pen = first ?? currentPen(state)
  const look = pen ? LOOKS[pen.tool] : null
  const pick = (tool: DrawTool) => onChange({ ...state, tool })
  const set = (change: { color?: string; width?: number; opacity?: number }, step?: string) => (selecting ? onStyle(change, step) : onChange(withPen(state, change, PALETTE)))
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
        <button type="button" className={`draw-tool ${selecting ? 'on' : ''}`} aria-pressed={selecting} title={t('draw.tool.select.hint')} onClick={() => pick('select')}>
          <svg width="40" height="26" viewBox="0 0 40 26" aria-hidden="true">
            <rect x="7" y="4" width="22" height="15" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeDasharray="3.5 2.5" />
            <path d="M24 12l9.5 4-4 1.5-1.5 4z" fill="currentColor" stroke="#ffffff" strokeWidth="0.8" strokeLinejoin="round" />
          </svg>
          <span>{t('draw.tool.select')}</span>
        </button>
        <button type="button" className={`draw-tool ${state.tool === 'eraser' ? 'on' : ''}`} aria-pressed={state.tool === 'eraser'} title={t('draw.tool.eraser.hint')} onClick={() => pick('eraser')}>
          <svg width="40" height="26" viewBox="0 0 40 26" aria-hidden="true">
            <path d="M14 20l-5-5a1.6 1.6 0 0 1 0-2.3L18.7 3a1.6 1.6 0 0 1 2.3 0l6 6a1.6 1.6 0 0 1 0 2.3L18 20zM13 9l8 8M12 20h18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>{t('draw.tool.eraser')}</span>
        </button>
        <span className="draw-sep" />
        <button type="button" className={`draw-tool ${layersOpen ? 'on' : ''}`} aria-pressed={layersOpen} title={t('draw.layers.hint')} onClick={onToggleLayers}>
          <svg width="40" height="26" viewBox="0 0 40 26" aria-hidden="true">
            <path d="M20 4l11 5-11 5-11-5zM9 13.5l11 5 11-5M9 18l11 5 11-5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>{t('draw.layers')}</span>
        </button>
        <button type="button" className="draw-tool draw-structure" title={t('sketch.hint')} onClick={onStructure}>
          <svg width="40" height="26" viewBox="0 0 40 26" aria-hidden="true">
            <path d="M4 6.5c2-1.6 7-1.2 9 .2 1 2.6.8 6-.2 8-2.4 1-6.6.8-8.6-.2-.8-2.4-.6-5.6-.2-8z" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
            <path d="M15 11h3m-1.5-2.2L19 11l-2.5 2.2" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
            <rect x="21" y="6" width="9" height="9" rx="2" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <path d="M30 10.5h3" stroke="currentColor" strokeWidth="1.5" />
            <rect x="33" y="7.5" width="5" height="6" rx="1.5" fill="currentColor" />
          </svg>
          <span>{t('sketch.button')}</span>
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
            <SmoothRange
              className="draw-slider"
              min={look.widths[0] / 2}
              max={look.widths[look.widths.length - 1] * 2}
              step={0.5}
              value={pen.width}
              aria-label={t('draw.width')}
              title={`${t('draw.width')} ${pen.width}`}
              onValue={(width) => set({ width }, 'stroke-width')}
            />
          </div>
          <span className="draw-sep" />
          <label className="draw-opacity" title={t('draw.opacity')}>
            <span>{Math.round(pen.opacity * 100)} %</span>
            <SmoothRange className="draw-slider" min={0.1} max={1} step={0.05} value={pen.opacity} aria-label={t('draw.opacity')} onValue={(opacity) => set({ opacity }, 'stroke-opacity')} />
          </label>
          {!selecting && look.shapedTip && (
            <>
              <span className="draw-sep" />
              <div className="draw-nib" role="group" aria-label={t('draw.nib')}>
                <div className="draw-modes">
                  <button type="button" className={`draw-mode ${!pen.nib ? 'on' : ''}`} aria-pressed={!pen.nib} onClick={() => onChange(withPen(state, { nib: null }, PALETTE))}>
                    {t('draw.nib.round')}
                  </button>
                  <button type="button" className={`draw-mode ${pen.nib ? 'on' : ''}`} aria-pressed={!!pen.nib} title={t('draw.nib.flatHint')} onClick={() => onChange(withPen(state, { nib: pen.nib ?? LOOKS[pen.tool].nib ?? { angle: 35, roundness: 0.35 } }, PALETTE))}>
                    {t('draw.nib.flat')}
                  </button>
                </div>
                {pen.nib && (
                  <>
                    <svg className="draw-nib-preview" width="26" height="26" viewBox="-13 -13 26 26" aria-hidden="true">
                      <ellipse rx={10} ry={Math.max(1, 10 * pen.nib.roundness)} transform={`rotate(${pen.nib.angle})`} fill={pen.color} />
                    </svg>
                    <label className="draw-opacity" title={t('draw.nib.angle')}>
                      <span>{Math.round(pen.nib.angle)}°</span>
                      <SmoothRange className="draw-slider" min={0} max={180} step={1} value={pen.nib.angle} aria-label={t('draw.nib.angle')} onValue={(angle) => onChange(withPen(state, { nib: { ...pen.nib!, angle } }, PALETTE))} />
                    </label>
                    <label className="draw-opacity" title={t('draw.nib.roundness')}>
                      <span>{Math.round(pen.nib.roundness * 100)} %</span>
                      <SmoothRange className="draw-slider" min={0.05} max={1} step={0.05} value={pen.nib.roundness} aria-label={t('draw.nib.roundness')} onValue={(roundness) => onChange(withPen(state, { nib: { ...pen.nib!, roundness } }, PALETTE))} />
                    </label>
                    <label className="draw-check" title={t('draw.nib.followsHint')}>
                      <input type="checkbox" checked={"nibFollows" in pen && pen.nibFollows} onChange={(e) => onChange(withPen(state, { nibFollows: e.target.checked }, PALETTE))} /> {t('draw.nib.follows')}
                    </label>
                  </>
                )}
              </div>
            </>
          )}
          {selecting && (
            <>
              <span className="draw-sep" />
              <span className="draw-selected">
                {selection.length} {t('draw.select.count')}
              </span>
              <button type="button" className="mini" title={t('draw.select.deleteHint')} onClick={onDeleteSelection}>
                {t('draw.select.delete')}
              </button>
            </>
          )}
        </div>
      ) : selecting ? (
        <div className="draw-row draw-options draw-hint">{t('draw.select.none')}</div>
      ) : (
        <div className="draw-row draw-options">
          <div className="draw-modes" role="group" aria-label={t('draw.eraser.mode')}>
            {([false, true] as const).map((whole) => (
              <button key={String(whole)} type="button" className={`draw-mode ${state.eraser.whole === whole ? 'on' : ''}`} aria-pressed={state.eraser.whole === whole} title={t(whole ? 'draw.eraser.wholeHint' : 'draw.eraser.partHint')} onClick={() => onChange({ ...state, eraser: { ...state.eraser, whole } })}>
                {t(whole ? 'draw.eraser.whole' : 'draw.eraser.part')}
              </button>
            ))}
          </div>
          <span className="draw-sep" />
          <div className="draw-widths" role="group" aria-label={t('draw.eraser.size')}>
            {ERASER_SIZES.map((size, i) => (
              <button key={size} type="button" className={`draw-width draw-eraser-size ${state.eraser.size === size ? 'on' : ''}`} aria-pressed={state.eraser.size === size} title={`${t('draw.eraser.size')} ${size}`} aria-label={`${t('draw.eraser.size')} ${size}`} onClick={() => onChange({ ...state, eraser: { ...state.eraser, size } })}>
                <span style={{ width: 6 + i * 4, height: 6 + i * 4 }} />
              </button>
            ))}
          </div>
          <span className="draw-hint">{t(state.eraser.whole ? 'draw.eraser.wholeNote' : 'draw.eraser.note')}</span>
        </div>
      )}
      <div className="draw-row draw-writing">
        <button type="button" className="mini" title={t('page.insertHint')} onClick={onPage}>
          ▭ {t('page.insert')}
        </button>
        <button type="button" className={`mini ${zoomOpen ? 'on' : ''}`} aria-pressed={zoomOpen} title={t('zoomWriter.hint')} onClick={onToggleZoom}>
          🔍 {t('zoomWriter.title')}
        </button>
        <span className="draw-sep" />
        <div className="draw-modes" role="group" aria-label={t('draw.stabilizer')} title={t('draw.stabilizerHint')}>
          <span className="draw-label">{t('draw.stabilizer')}</span>
          {STABILIZERS.map((level) => (
            <button key={level} type="button" className={`draw-mode ${state.stabilizer === level ? 'on' : ''}`} aria-pressed={state.stabilizer === level} onClick={() => onChange({ ...state, stabilizer: level })}>
              {t(`draw.stabilizer.${level}`)}
            </button>
          ))}
        </div>
        <label className="draw-check" title={t('draw.intoTopicsHint')}>
          <input type="checkbox" checked={state.intoTopics} onChange={(e) => onChange({ ...state, intoTopics: e.target.checked })} /> {t('draw.intoTopics')}
        </label>
        <label className="draw-check" title={t('draw.holdShapesHint')}>
          <input type="checkbox" checked={state.holdShapes} onChange={(e) => onChange({ ...state, holdShapes: e.target.checked })} /> {t('draw.holdShapes')}
        </label>
      </div>
      <div className="draw-hint">
        {t('draw.onLayer')}: <strong>{layerName}</strong> · {t('draw.hint')}
      </div>
    </div>
  )
}
