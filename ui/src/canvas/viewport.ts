/**
 * The canvas is unbounded. The viewport is described by the world point shown
 * at the centre of the screen and a zoom factor. All drawing converts world
 * coordinates to screen coordinates here, in double precision, so the SVG only
 * ever sees small numbers and stays sharp far away from the origin.
 */
export interface Viewport {
  /** World coordinate at the centre of the screen. */
  cx: number
  cy: number
  zoom: number
  /** Screen size in CSS pixels. */
  width: number
  height: number
}

export interface Vec {
  x: number
  y: number
}

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export const MIN_ZOOM = 0.02
export const MAX_ZOOM = 40

export const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z))

export function toScreen(vp: Viewport, p: Vec): Vec {
  return {
    x: (p.x - vp.cx) * vp.zoom + vp.width / 2,
    y: (p.y - vp.cy) * vp.zoom + vp.height / 2,
  }
}

export function toWorld(vp: Viewport, s: Vec): Vec {
  return {
    x: (s.x - vp.width / 2) / vp.zoom + vp.cx,
    y: (s.y - vp.height / 2) / vp.zoom + vp.cy,
  }
}

/** Zooms by `factor` keeping the world point under `anchor` (screen) fixed. */
export function zoomAt(vp: Viewport, anchor: Vec, factor: number): Viewport {
  const zoom = clampZoom(vp.zoom * factor)
  const before = toWorld(vp, anchor)
  const next = { ...vp, zoom }
  const after = toWorld(next, anchor)
  return { ...next, cx: vp.cx + before.x - after.x, cy: vp.cy + before.y - after.y }
}

/** Moves the view by a screen-space delta (content follows the pointer). */
export function panBy(vp: Viewport, dx: number, dy: number): Viewport {
  return { ...vp, cx: vp.cx - dx / vp.zoom, cy: vp.cy - dy / vp.zoom }
}

/** Visible world rectangle, optionally grown by a screen-space margin. */
export function visibleWorld(vp: Viewport, marginPx = 0): Rect {
  const tl = toWorld(vp, { x: -marginPx, y: -marginPx })
  const w = (vp.width + 2 * marginPx) / vp.zoom
  const h = (vp.height + 2 * marginPx) / vp.zoom
  return { x: tl.x, y: tl.y, w, h }
}

export function intersects(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
}

export function unionRects(rects: Rect[]): Rect | null {
  if (rects.length === 0) return null
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  for (const r of rects) {
    x0 = Math.min(x0, r.x)
    y0 = Math.min(y0, r.y)
    x1 = Math.max(x1, r.x + r.w)
    y1 = Math.max(y1, r.y + r.h)
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}

/** Viewport that shows `bounds` with padding, never zooming in beyond 100 %. */
export function fitTo(vp: Viewport, bounds: Rect, paddingPx = 64): Viewport {
  const availW = Math.max(1, vp.width - 2 * paddingPx)
  const availH = Math.max(1, vp.height - 2 * paddingPx)
  const zoom = clampZoom(Math.min(1, availW / Math.max(bounds.w, 1), availH / Math.max(bounds.h, 1)))
  return { ...vp, zoom, cx: bounds.x + bounds.w / 2, cy: bounds.y + bounds.h / 2 }
}

/**
 * Grid spacing in world units: the base step multiplied by 5 until dots are at
 * least `minPx` apart on screen. Gives a calm, density-adaptive grid at any zoom.
 */
export function gridStep(zoom: number, base = 24, minPx = 14): number {
  let step = base
  while (step * zoom < minPx) step *= 5
  while (step / 5 >= base && (step / 5) * zoom >= minPx) step /= 5
  return step
}

/** Screen offset of the first grid line, so the grid pattern needs only small numbers. */
export function gridPhase(vp: Viewport, step: number): Vec {
  // Works from the view centre, not the origin, which may be astronomically far away.
  const mod = (a: number, m: number) => ((a % m) + m) % m
  const px = step * vp.zoom
  return {
    x: mod(vp.width / 2 - mod(vp.cx, step) * vp.zoom, px),
    y: mod(vp.height / 2 - mod(vp.cy, step) * vp.zoom, px),
  }
}
