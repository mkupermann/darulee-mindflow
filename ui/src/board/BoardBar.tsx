// The board tools along the left edge, as on a whiteboard: select, hand,
// sticky note, text, shape, pen, connection, frame. Choose a tool, then
// click or drag on the canvas; afterwards the selection tool is back.

import { useState, type ReactNode } from 'react'
import { shapePath } from '../canvas/shapes'
import type { ShapeKind } from '../generated/ShapeKind'
import type { MessageKey } from '../i18n'
import { BOARD_SHAPES, STICKY_COLORS, type BoardTool } from './tools'

interface Props {
  tool: BoardTool
  onTool: (tool: BoardTool) => void
  shape: ShapeKind
  onShape: (shape: ShapeKind) => void
  stickyColor: string
  onStickyColor: (color: string) => void
  drawing: boolean
  onPen: () => void
  /** Space taken on the left by a palette. */
  left: number
  t: (key: MessageKey) => string
}

const ICONS: Record<Exclude<BoardTool, 'shape'> | 'pen', string> = {
  select: 'M6 3l12 9-5.5 1.2L16 20l-2.6 1.1-2.6-6.6L6 18z',
  hand: 'M8 12V6.5a1.5 1.5 0 0 1 3 0V11m0-5.5V4.5a1.5 1.5 0 0 1 3 0V11m0-4.5a1.5 1.5 0 0 1 3 0V12m0-3.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1.5a6 6 0 0 1-5-2.7L4.2 14a1.6 1.6 0 0 1 2.6-1.9L8 13.5',
  sticky: 'M5 4h14v10l-5 6H5zM14 20v-6h5',
  text: 'M5 6V4h14v2M12 4v16M9 20h6',
  pen: 'M4 20l4-1 11-11-3-3L5 16zM14 6l3 3',
  connect: 'M6 18a2 2 0 1 1 0-4 2 2 0 0 1 0 4zM18 10a2 2 0 1 1 0-4 2 2 0 0 1 0 4zM7.5 14.5l9-6',
  frame: 'M7 3v18M17 3v18M3 7h18M3 17h18',
}

function Glyph({ d }: { d: string }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
      <path d={d} fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function ShapeGlyph({ shape }: { shape: ShapeKind }) {
  return (
    <svg width="22" height="22" viewBox="-1 -1 26 20" aria-hidden="true">
      <path d={shapePath(shape, 24, 18, 4)} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinejoin="round" />
    </svg>
  )
}

export function BoardBar({ tool, onTool, shape, onShape, stickyColor, onStickyColor, drawing, onPen, left, t }: Props) {
  const [open, setOpen] = useState<'shape' | 'sticky' | null>(null)
  const button = (id: BoardTool, label: MessageKey, glyph: ReactNode, flyout?: 'shape' | 'sticky') => (
    <button
      type="button"
      className={`board-tool ${tool === id && !drawing ? 'on' : ''}`}
      aria-pressed={tool === id && !drawing}
      title={t(label)}
      aria-label={t(label)}
      onClick={() => {
        onTool(id)
        setOpen(flyout && open !== flyout ? flyout : null)
      }}
    >
      {glyph}
      {flyout && <span className="board-more" aria-hidden="true" />}
    </button>
  )
  return (
    <div className="board-bar overlay" role="toolbar" aria-orientation="vertical" aria-label={t('board.title')} style={{ left: left + 12 }}>
      {button('select', 'board.select', <Glyph d={ICONS.select} />)}
      {button('hand', 'board.hand', <Glyph d={ICONS.hand} />)}
      <span className="board-sep" />
      {button(
        'sticky',
        'board.sticky',
        <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
          <path d={ICONS.sticky} fill={stickyColor} stroke="currentColor" strokeWidth={1.5} strokeLinejoin="round" />
        </svg>,
        'sticky',
      )}
      {button('text', 'board.text', <Glyph d={ICONS.text} />)}
      {button('shape', 'board.shape', <ShapeGlyph shape={shape} />, 'shape')}
      <button type="button" className={`board-tool ${drawing ? 'on' : ''}`} aria-pressed={drawing} title={t('board.pen')} aria-label={t('board.pen')} onClick={onPen}>
        <Glyph d={ICONS.pen} />
      </button>
      {button('connect', 'board.connect', <Glyph d={ICONS.connect} />)}
      {button('frame', 'board.frame', <Glyph d={ICONS.frame} />)}
      {open === 'sticky' && (
        <div className="board-flyout" role="group" aria-label={t('board.stickyColor')}>
          {STICKY_COLORS.map((c) => (
            <button key={c} type="button" className={`board-swatch ${c === stickyColor ? 'on' : ''}`} style={{ background: c.slice(0, 7) }} aria-label={`${t('board.stickyColor')} ${c.slice(0, 7)}`} aria-pressed={c === stickyColor} onClick={() => {
              onStickyColor(c)
              setOpen(null)
            }} />
          ))}
        </div>
      )}
      {open === 'shape' && (
        <div className="board-flyout board-shapes" role="group" aria-label={t('board.shape')}>
          {BOARD_SHAPES.map((s) => (
            <button key={s} type="button" className={`board-tool ${s === shape ? 'on' : ''}`} title={t(`shape.${s}` as MessageKey)} aria-label={t(`shape.${s}` as MessageKey)} aria-pressed={s === shape} onClick={() => {
              onShape(s)
              onTool('shape')
              setOpen(null)
            }}>
              <ShapeGlyph shape={s} />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
