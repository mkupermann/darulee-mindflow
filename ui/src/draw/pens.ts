// The drawing tools as the user has set them: every tool remembers its own
// colour, width and opacity, like pens lying on a desk.

import type { Pen } from '../canvas/Canvas'
import type { StrokeTool } from '../generated/StrokeTool'
import { STABILIZERS, type Stabilizer } from './ink'
import { LOOKS, TOOLS } from './strokes'

export type DrawTool = StrokeTool | 'eraser' | 'select'

const isPen = (tool: DrawTool): tool is StrokeTool => tool !== 'eraser' && tool !== 'select'

export interface Eraser {
  /** Diameter on screen in pixels. */
  size: number
  /** Removes whole strokes instead of the parts it touches. */
  whole: boolean
}

export const ERASER_SIZES = [8, 16, 32, 64]

export interface DrawState {
  tool: DrawTool
  pens: Record<StrokeTool, Pen>
  eraser: Eraser
  /** Colours chosen outside the palette, newest first. */
  recent: string[]
  /** How much the hand is calmed while writing. */
  stabilizer: Stabilizer
  /** Writing that starts on a topic belongs to the topic and moves with it. */
  intoTopics: boolean
  /** Resting the pen at the end of a stroke makes it a straight line or a clean shape. */
  holdShapes: boolean
}

const KEY = 'draw'
const HEX = /^#[0-9a-f]{6}$/i

export function defaultDraw(): DrawState {
  const pens = {} as Record<StrokeTool, Pen>
  for (const tool of TOOLS) pens[tool] = { tool, color: LOOKS[tool].color, width: LOOKS[tool].width, opacity: 1, nib: LOOKS[tool].nib ?? null, nibFollows: false }
  return { tool: 'pen', pens, eraser: { size: 16, whole: false }, recent: [], stabilizer: 'light', intoTopics: true, holdShapes: true }
}

/** What was stored, as far as it is valid; anything else falls back to the defaults. */
export function parseDraw(raw: string | null): DrawState {
  const state = defaultDraw()
  if (!raw) return state
  try {
    const saved = JSON.parse(raw) as Partial<DrawState>
    if (saved.tool === 'eraser' || saved.tool === 'select' || TOOLS.includes(saved.tool as StrokeTool)) state.tool = saved.tool as DrawTool
    for (const tool of TOOLS) {
      const pen = saved.pens?.[tool]
      if (!pen) continue
      if (typeof pen.color === 'string' && HEX.test(pen.color)) state.pens[tool].color = pen.color
      if (typeof pen.width === 'number' && pen.width > 0 && pen.width <= 200) state.pens[tool].width = pen.width
      if (typeof pen.opacity === 'number' && pen.opacity >= 0.1 && pen.opacity <= 1) state.pens[tool].opacity = pen.opacity
      if (pen.nib === null) state.pens[tool].nib = null
      else if (pen.nib && LOOKS[tool].shapedTip && typeof pen.nib.angle === 'number' && pen.nib.angle >= 0 && pen.nib.angle <= 180 && typeof pen.nib.roundness === 'number' && pen.nib.roundness >= 0.05 && pen.nib.roundness <= 1) state.pens[tool].nib = { angle: pen.nib.angle, roundness: pen.nib.roundness }
      if (typeof pen.nibFollows === 'boolean') state.pens[tool].nibFollows = pen.nibFollows
    }
    if (saved.eraser && ERASER_SIZES.includes(saved.eraser.size)) state.eraser.size = saved.eraser.size
    if (saved.eraser && typeof saved.eraser.whole === 'boolean') state.eraser.whole = saved.eraser.whole
    if (STABILIZERS.includes(saved.stabilizer as Stabilizer)) state.stabilizer = saved.stabilizer as Stabilizer
    if (typeof saved.intoTopics === 'boolean') state.intoTopics = saved.intoTopics
    if (typeof saved.holdShapes === 'boolean') state.holdShapes = saved.holdShapes
    if (Array.isArray(saved.recent)) state.recent = saved.recent.filter((c) => typeof c === 'string' && HEX.test(c)).slice(0, 6)
  } catch {
    // Unreadable settings: start with the defaults.
  }
  return state
}

export function loadDraw(): DrawState {
  try {
    return parseDraw(localStorage.getItem(KEY))
  } catch {
    return defaultDraw()
  }
}

export function storeDraw(state: DrawState) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    // Without storage the settings last for this session.
  }
}

/** The pen in hand, or null while erasing or selecting. */
export function currentPen(state: DrawState): Pen | null {
  return isPen(state.tool) ? state.pens[state.tool] : null
}

/** The state with a change to the pen in hand. A colour from outside the palette joins the recent ones. */
export function withPen(state: DrawState, change: Partial<Omit<Pen, 'tool'>>, palette: string[]): DrawState {
  if (!isPen(state.tool)) return state
  const pen = { ...state.pens[state.tool], ...change }
  let recent = state.recent
  if (change.color && !palette.includes(change.color.toLowerCase())) recent = [change.color, ...recent.filter((c) => c !== change.color)].slice(0, 6)
  return { ...state, pens: { ...state.pens, [state.tool]: pen }, recent }
}
