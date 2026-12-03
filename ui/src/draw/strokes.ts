// Freehand strokes: how each tool looks, the outline of a stroke, and the
// handling of the points while drawing. A stroke is a filled outline whose
// width follows the pressure; the outline comes from perfect-freehand (MIT).

import { getStroke } from 'perfect-freehand'
import type { Rect } from '../canvas/viewport'
import type { Stroke } from '../generated/Stroke'
import type { StrokeTool } from '../generated/StrokeTool'

export const TOOLS: StrokeTool[] = ['pencil', 'crayon', 'pen', 'fineliner', 'brush', 'marker', 'airbrush']

export interface Look {
  /** How much the width follows the pressure (0 none, 1 fully). */
  thinning: number
  smoothing: number
  streamline: number
  /** Length of the pointed ends, in tip widths. */
  taper: number
  /** Round ends; without, the stroke ends flat like a chisel tip. */
  round: boolean
  /** What the tool itself lets through (0 to 1). */
  opacity: number
  /** How much a light hand fades the whole stroke (0 none, 1 fully). */
  pressureFade: number
  texture: 'none' | 'grain' | 'coarse' | 'soft'
  /** Overlapping strokes darken instead of covering. */
  multiply: boolean
  /** Tip widths offered, and the one a new tool starts with. */
  widths: number[]
  width: number
  color: string
}

export const LOOKS: Record<StrokeTool, Look> = {
  pencil: { thinning: 0.3, smoothing: 0.5, streamline: 0.35, taper: 0, round: true, opacity: 0.9, pressureFade: 0.6, texture: 'grain', multiply: false, widths: [1.5, 2.5, 4, 6], width: 2.5, color: '#3c4043' },
  crayon: { thinning: 0.2, smoothing: 0.45, streamline: 0.3, taper: 0, round: true, opacity: 0.85, pressureFade: 0.5, texture: 'coarse', multiply: false, widths: [4, 7, 11, 16], width: 7, color: '#d93025' },
  pen: { thinning: 0.72, smoothing: 0.55, streamline: 0.45, taper: 1.5, round: true, opacity: 1, pressureFade: 0, texture: 'none', multiply: false, widths: [2, 3.5, 5, 8], width: 3.5, color: '#1a3a8f' },
  fineliner: { thinning: 0, smoothing: 0.5, streamline: 0.4, taper: 0, round: true, opacity: 1, pressureFade: 0, texture: 'none', multiply: false, widths: [1, 1.8, 2.6, 4], width: 1.8, color: '#202124' },
  brush: { thinning: 0.88, smoothing: 0.6, streamline: 0.5, taper: 4, round: true, opacity: 0.92, pressureFade: 0.15, texture: 'none', multiply: false, widths: [6, 10, 16, 26], width: 10, color: '#188038' },
  marker: { thinning: 0.06, smoothing: 0.5, streamline: 0.45, taper: 0, round: false, opacity: 0.5, pressureFade: 0.1, texture: 'none', multiply: true, widths: [8, 14, 22, 32], width: 14, color: '#fbbc04' },
  airbrush: { thinning: 0.35, smoothing: 0.6, streamline: 0.5, taper: 0, round: true, opacity: 0.6, pressureFade: 0.7, texture: 'soft', multiply: false, widths: [14, 24, 40, 64], width: 24, color: '#1a73e8' },
}

/** Colours offered first; any other colour comes from the colour field. */
export const PALETTE = ['#202124', '#5f6368', '#d93025', '#e8710a', '#fbbc04', '#188038', '#12b5cb', '#1a73e8', '#1a3a8f', '#9334e6', '#e52592', '#8d5524']

/** Pressure used where the device reports none. */
export const NO_PRESSURE = 0.5

const r2 = (n: number) => Math.round(n * 100) / 100

/** A closed outline as an SVG path, corners rounded through the midpoints. */
function outlinePath(pts: number[][]): string {
  if (pts.length < 3) return ''
  let d = `M${r2(pts[0][0])},${r2(pts[0][1])}Q`
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]
    const b = pts[(i + 1) % pts.length]
    d += `${r2(a[0])},${r2(a[1])} ${r2((a[0] + b[0]) / 2)},${r2((a[1] + b[1]) / 2)} `
  }
  return `${d}Z`
}

/**
 * The outline of a path given as flat triples `x, y, pressure`. An end the
 * eraser cut (`cut`) is blunt: no taper, no round cap.
 */
export function outline(points: ArrayLike<number>, tool: StrokeTool, width: number, finished = true, cut: readonly [boolean, boolean] = [false, false]): string {
  const look = LOOKS[tool]
  const input: number[][] = []
  for (let i = 0; i + 2 < points.length; i += 3) input.push([points[i], points[i + 1], points[i + 2]])
  if (!input.length) return ''
  const tip = (isCut: boolean) => (isCut ? { taper: 0, cap: false } : { taper: look.taper ? look.taper * width : false, cap: look.round })
  return outlinePath(
    getStroke(input, {
      size: width,
      thinning: look.thinning,
      smoothing: look.smoothing,
      streamline: look.streamline,
      simulatePressure: false,
      last: finished,
      start: tip(cut[0]),
      end: tip(cut[1]),
    }),
  )
}

const paths = new Map<string, string>()

/** The outline of a stroke relative to its origin. The path of a stroke never changes, so it is computed once. */
export function strokePath(s: Stroke): string {
  const key = `${s.id}|${s.tool}|${s.width}|${s.cut_ends[0] ? 1 : 0}${s.cut_ends[1] ? 1 : 0}`
  let d = paths.get(key)
  if (d === undefined) {
    if (paths.size > 20000) paths.clear()
    d = outline(s.points, s.tool, s.width, true, s.cut_ends)
    paths.set(key, d)
  }
  return d
}

export function meanPressure(points: ArrayLike<number>): number {
  let sum = 0
  let n = 0
  for (let i = 2; i < points.length; i += 3) {
    sum += points[i]
    n++
  }
  return n ? sum / n : NO_PRESSURE
}

/** How opaque a stroke is drawn: its own setting, the tool, and how hard it was pressed. */
export function strokeOpacity(s: Pick<Stroke, 'tool' | 'opacity' | 'points'>): number {
  const look = LOOKS[s.tool]
  return r2(s.opacity * look.opacity * (1 - look.pressureFade * (1 - Math.min(1, meanPressure(s.points) * 1.25))))
}

/** How far a stroke reaches beyond its path on each side. */
export function reach(s: Pick<Stroke, 'tool' | 'width'>): number {
  return LOOKS[s.tool].texture === 'soft' ? s.width * 1.6 : s.width * 0.6
}

/** The rectangle a stroke covers, in sheet coordinates. */
export function strokeBounds(s: Stroke): Rect {
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  for (let i = 0; i + 2 < s.points.length; i += 3) {
    x0 = Math.min(x0, s.points[i])
    x1 = Math.max(x1, s.points[i])
    y0 = Math.min(y0, s.points[i + 1])
    y1 = Math.max(y1, s.points[i + 1])
  }
  const m = reach(s)
  return { x: s.origin.x + x0 - m, y: s.origin.y + y0 - m, w: x1 - x0 + 2 * m, h: y1 - y0 + 2 * m }
}

/**
 * The pressure a mouse or finger would have had: fast movement is light,
 * slow movement firm, changing gradually. `distance` is how far the pointer
 * went since the last position, in screen pixels.
 */
export function simulatedPressure(previous: number, distance: number): number {
  const speed = Math.min(1, distance / 30)
  const wanted = 0.9 - 0.65 * speed
  return Math.min(1, Math.max(0.05, previous + (wanted - previous) * 0.2))
}

/** True when the device reports how hard it is pressed. A mouse reports a fixed 0.5, many touch screens 0 or 1. */
export function hasPressure(pointerType: string, pressure: number): boolean {
  return pointerType === 'pen' || (pressure > 0 && pressure !== 0.5 && pressure !== 1)
}

/**
 * Fewer points for the same path (Ramer-Douglas-Peucker): a point goes when
 * it lies within `tolerance` of the line between its neighbours and its
 * pressure fits in between as well.
 */
export function simplify(points: number[], tolerance: number): number[] {
  const n = Math.floor(points.length / 3)
  if (n <= 2) return points.slice(0, n * 3)
  const keep = new Uint8Array(n)
  keep[0] = keep[n - 1] = 1
  const stack: [number, number][] = [[0, n - 1]]
  while (stack.length) {
    const [a, b] = stack.pop()!
    const ax = points[a * 3]
    const ay = points[a * 3 + 1]
    const ap = points[a * 3 + 2]
    const dx = points[b * 3] - ax
    const dy = points[b * 3 + 1] - ay
    const dp = points[b * 3 + 2] - ap
    const len2 = dx * dx + dy * dy
    let worst = 0
    let at = -1
    for (let i = a + 1; i < b; i++) {
      const px = points[i * 3] - ax
      const py = points[i * 3 + 1] - ay
      const t = len2 ? Math.max(0, Math.min(1, (px * dx + py * dy) / len2)) : 0
      const off = Math.hypot(px - t * dx, py - t * dy)
      // A change in pressure counts like a deviation of the path.
      const press = Math.abs(points[i * 3 + 2] - (ap + t * dp)) * tolerance * 8
      const d = Math.max(off, press)
      if (d > worst) {
        worst = d
        at = i
      }
    }
    if (at >= 0 && worst > tolerance) {
      keep[at] = 1
      stack.push([a, at], [at, b])
    }
  }
  const out: number[] = []
  for (let i = 0; i < n; i++) if (keep[i]) out.push(points[i * 3], points[i * 3 + 1], points[i * 3 + 2])
  return out
}

/** Most points a stroke may have (the core refuses more). */
export const MAX_POINTS = 20000

/**
 * What is stored for a path drawn in sheet coordinates: an origin and the
 * points relative to it, thinned out and rounded.
 */
export function finishStroke(world: number[], tolerance: number): { origin: { x: number; y: number }; points: number[] } {
  let pts = simplify(world, tolerance)
  for (let t = tolerance * 2; pts.length / 3 > MAX_POINTS; t *= 2) pts = simplify(world, t)
  const origin = { x: r2(pts[0]), y: r2(pts[1]) }
  const points: number[] = []
  for (let i = 0; i + 2 < pts.length; i += 3) points.push(r2(pts[i] - origin.x), r2(pts[i + 1] - origin.y), Math.min(1, Math.max(0, r2(pts[i + 2]))))
  return { origin, points }
}

/** True when `p` (sheet coordinates) lies on the stroke or within `radius` of it. */
export function hitStroke(s: Stroke, p: { x: number; y: number }, radius: number): boolean {
  const x = p.x - s.origin.x
  const y = p.y - s.origin.y
  const r = radius + s.width / 2
  const pts = s.points
  if (pts.length === 3) return Math.hypot(x - pts[0], y - pts[1]) <= r
  for (let i = 0; i + 5 < pts.length; i += 3) {
    const dx = pts[i + 3] - pts[i]
    const dy = pts[i + 4] - pts[i + 1]
    const len2 = dx * dx + dy * dy
    const t = len2 ? Math.max(0, Math.min(1, ((x - pts[i]) * dx + (y - pts[i + 1]) * dy) / len2)) : 0
    if (Math.hypot(x - pts[i] - t * dx, y - pts[i + 1] - t * dy) <= r) return true
  }
  return false
}
