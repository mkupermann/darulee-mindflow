// Scaling and rotating freehand strokes: an affine map of the sheet, shown
// as a preview while the handle is dragged and applied to the points once
// it is let go.

import type { Stroke } from '../generated/Stroke'
import type { StrokeShape } from '../generated/StrokeShape'

/** x' = a·x + c·y + e, y' = b·x + d·y + f (the order of SVG's matrix()). */
export interface Affine {
  a: number
  b: number
  c: number
  d: number
  e: number
  f: number
}

export const IDENTITY: Affine = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }

export function apply(m: Affine, p: { x: number; y: number }): { x: number; y: number } {
  return { x: m.a * p.x + m.c * p.y + m.e, y: m.b * p.x + m.d * p.y + m.f }
}

/** Uniform scaling by `s` about `anchor` (the corner that stays). */
export function scaleAbout(anchor: { x: number; y: number }, s: number): Affine {
  return { a: s, b: 0, c: 0, d: s, e: anchor.x * (1 - s), f: anchor.y * (1 - s) }
}

/** Rotation by `angle` (radians, clockwise on screen) about `center`. */
export function rotateAbout(center: { x: number; y: number }, angle: number): Affine {
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  return { a: cos, b: sin, c: -sin, d: cos, e: center.x - cos * center.x + sin * center.y, f: center.y - sin * center.x - cos * center.y }
}

/** How much a map scales lengths (the same in every direction for scaling and rotating). */
export function scaleOf(m: Affine): number {
  return Math.sqrt(Math.abs(m.a * m.d - m.b * m.c))
}

/** The same map for coordinates measured from `base` (strokes are drawn relative to a base point). */
export function relativeTo(m: Affine, base: { x: number; y: number }): Affine {
  return { ...m, e: m.a * base.x + m.c * base.y + m.e - base.x, f: m.b * base.x + m.d * base.y + m.f - base.y }
}

/**
 * The scale for a corner handle dragged from `from` to `to` with the
 * opposite corner `anchor` fixed: the share of the distance along the
 * diagonal, never below `min`.
 */
export function cornerScale(anchor: { x: number; y: number }, from: { x: number; y: number }, to: { x: number; y: number }, min = 0.05): number {
  const dx = from.x - anchor.x
  const dy = from.y - anchor.y
  const len2 = dx * dx + dy * dy
  if (len2 === 0) return 1
  return Math.max(min, ((to.x - anchor.x) * dx + (to.y - anchor.y) * dy) / len2)
}

const r2 = (n: number) => Math.round(n * 100) / 100

/** The new shape of a stroke under the map: place, path and tip width (pressure stays). */
export function reshape(s: Stroke, m: Affine): StrokeShape {
  const origin = apply(m, s.origin)
  const points: number[] = []
  for (let i = 0; i + 2 < s.points.length; i += 3) {
    const x = s.points[i]
    const y = s.points[i + 1]
    points.push(r2(m.a * x + m.c * y), r2(m.b * x + m.d * y), s.points[i + 2])
  }
  // Turning the stroke turns its tip with it.
  const turn = (Math.atan2(m.b, m.a) * 180) / Math.PI
  const nib = s.nib ? { angle: Math.round(((((s.nib.angle + turn) % 180) + 180) % 180) * 10) / 10, roundness: s.nib.roundness } : null
  return { stroke: s.id, origin: { x: r2(origin.x), y: r2(origin.y) }, points, width: Math.max(0.1, r2(s.width * scaleOf(m))), nib }
}
