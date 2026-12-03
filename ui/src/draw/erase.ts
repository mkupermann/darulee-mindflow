// Partial erasing and the freehand lasso. Erasing cuts strokes where the
// eraser went: the parts outside stay as strokes of their own, with blunt
// ends at the cut.

import type { Stroke } from '../generated/Stroke'
import { simplify } from './strokes'

export interface Vec {
  x: number
  y: number
}

/** A part of a stroke left after erasing: points relative to the stroke's origin. */
export interface Piece {
  points: number[]
  cut: [boolean, boolean]
}

const dist2ToSegment = (px: number, py: number, a: Vec, b: Vec) => {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len2 = dx * dx + dy * dy
  const t = len2 ? Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / len2)) : 0
  const ex = px - a.x - t * dx
  const ey = py - a.y - t * dy
  return ex * ex + ey * ey
}

/** Points no further apart than `step`, pressure interpolated in between. */
export function resample(points: number[], step: number): number[] {
  const n = Math.floor(points.length / 3)
  if (n < 2 || !(step > 0)) return points.slice(0, n * 3)
  const out = [points[0], points[1], points[2]]
  for (let i = 1; i < n; i++) {
    const [ax, ay, ap] = [points[i * 3 - 3], points[i * 3 - 2], points[i * 3 - 1]]
    const [bx, by, bp] = [points[i * 3], points[i * 3 + 1], points[i * 3 + 2]]
    const parts = Math.min(2000, Math.ceil(Math.hypot(bx - ax, by - ay) / step))
    for (let k = 1; k <= parts; k++) {
      const t = k / parts
      out.push(ax + (bx - ax) * t, ay + (by - ay) * t, ap + (bp - ap) * t)
    }
  }
  return out
}

/**
 * What is left of a stroke after the eraser went along `path` (sheet
 * coordinates) with `radius`. A point goes when the eraser came closer to it
 * than the radius plus half the stroke's width, so the eraser removes what
 * it visibly touches. `null` means the stroke was not touched.
 */
export function cutStroke(stroke: Pick<Stroke, 'origin' | 'points' | 'width' | 'cut_ends'>, path: Vec[], radius: number, tolerance: number): Piece[] | null {
  if (!path.length) return null
  const reach = radius + stroke.width / 2
  const r2 = reach * reach
  // Eraser path relative to the stroke.
  const rel = path.map((p) => ({ x: p.x - stroke.origin.x, y: p.y - stroke.origin.y }))
  const touched = (x: number, y: number) => {
    if (rel.length === 1) return (x - rel[0].x) ** 2 + (y - rel[0].y) ** 2 < r2
    for (let i = 1; i < rel.length; i++) if (dist2ToSegment(x, y, rel[i - 1], rel[i]) < r2) return true
    return false
  }
  const single = stroke.points.length === 3
  if (single) return touched(stroke.points[0], stroke.points[1]) ? [] : null
  const pts = resample(stroke.points, Math.max(tolerance, reach / 3))
  const n = pts.length / 3
  const pieces: Piece[] = []
  let run: number[] = []
  let runStart = 0
  let any = false
  for (let i = 0; i < n; i++) {
    if (touched(pts[i * 3], pts[i * 3 + 1])) {
      any = true
      if (run.length) pieces.push({ points: run, cut: [runStart > 0 ? true : stroke.cut_ends[0], true] })
      run = []
    } else {
      if (!run.length) runStart = i
      run.push(pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2])
    }
  }
  if (!any) return null
  if (run.length) pieces.push({ points: run, cut: [runStart > 0 ? true : stroke.cut_ends[0], stroke.cut_ends[1]] })
  // A lone point left at a cut is a crumb, not a stroke.
  return pieces.filter((p) => p.points.length >= 6).map((p) => ({ ...p, points: simplify(p.points, tolerance) }))
}

/** True when the point lies inside the closed polygon. */
export function insidePolygon(x: number, y: number, poly: Vec[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]
    const b = poly[j]
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside
  }
  return inside
}

/** True when at least half of the stroke lies inside the lasso (sheet coordinates). */
export function inLasso(stroke: Pick<Stroke, 'origin' | 'points'>, lasso: Vec[]): boolean {
  if (lasso.length < 3) return false
  let inside = 0
  let all = 0
  for (let i = 0; i + 2 < stroke.points.length; i += 3) {
    all++
    if (insidePolygon(stroke.origin.x + stroke.points[i], stroke.origin.y + stroke.points[i + 1], lasso)) inside++
  }
  return all > 0 && inside * 2 >= all
}
