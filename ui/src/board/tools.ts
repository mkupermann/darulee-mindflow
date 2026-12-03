// The tools of the board and what they offer.

import type { ShapeKind } from '../generated/ShapeKind'

export type BoardTool = 'select' | 'hand' | 'sticky' | 'text' | 'shape' | 'connect' | 'frame'

/** Colours of sticky notes, light enough for dark text. */
export const STICKY_COLORS = ['#fff59dff', '#ffcc80ff', '#f8bbd0ff', '#d1c4e9ff', '#b3e5fcff', '#c5e1a5ff', '#e0e0e0ff', '#ffffffff']

/** Shapes offered for drawing out. */
export const BOARD_SHAPES: ShapeKind[] = ['rectangle', 'rounded_rectangle', 'ellipse', 'diamond', 'hexagon', 'parallelogram', 'cylinder', 'document', 'cloud', 'speech_bubble', 'star', 'arrow']

