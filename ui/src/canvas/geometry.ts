import type { LineShape } from '../generated/LineShape'
import type { Rect, Vec } from './viewport'

export const center = (r: Rect): Vec => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 })

const f = (n: number) => (Math.round(n * 100) / 100).toString()

/** Start and end of a branch line plus the direction it leaves the parent. */
export interface Attach {
  s: Vec
  e: Vec
  /** True when the branch runs left/right, false for up/down. */
  horizontal: boolean
}

/**
 * Where a branch line meets parent and child. Horizontal branches leave the
 * parent's side and enter the child's near side; for underlined children they
 * meet the end of the underline. Mostly vertical layouts use top/bottom edges.
 */
export function attachPoints(parent: Rect, child: Rect, childUnderlined: boolean, force?: 'h' | 'v'): Attach {
  const p = center(parent)
  const c = center(child)
  const dx = c.x - p.x
  const dy = c.y - p.y
  const vertical = force ? force === 'v' : Math.abs(dx) < (parent.w + child.w) / 2 && dy !== 0
  if (vertical) {
    const down = dy > 0 ? 1 : -1
    return { s: { x: p.x, y: p.y + (down * parent.h) / 2 }, e: { x: c.x, y: c.y - (down * child.h) / 2 }, horizontal: false }
  }
  const side = dx >= 0 ? 1 : -1
  return {
    s: { x: p.x + (side * parent.w) / 2, y: p.y },
    e: { x: c.x - (side * child.w) / 2, y: childUnderlined ? child.y + child.h : c.y },
    horizontal: true,
  }
}

/** Control points of the curved form, tangent to the leaving direction. */
function curveControls({ s, e, horizontal }: Attach): [Vec, Vec] {
  if (horizontal) {
    const k = Math.max(Math.abs(e.x - s.x) / 2, 8) * Math.sign(e.x - s.x || 1)
    return [{ x: s.x + k, y: s.y }, { x: e.x - k, y: e.y }]
  }
  const k = (Math.abs(e.y - s.y) / 2) * Math.sign(e.y - s.y || 1)
  return [{ x: s.x, y: s.y + k }, { x: e.x, y: e.y - k }]
}

export function linePath(a: Attach, shape: LineShape): string {
  const { s, e, horizontal } = a
  switch (shape) {
    case 'straight':
      return `M${f(s.x)},${f(s.y)} L${f(e.x)},${f(e.y)}`
    case 'orthogonal':
      return horizontal
        ? `M${f(s.x)},${f(s.y)} H${f((s.x + e.x) / 2)} V${f(e.y)} H${f(e.x)}`
        : `M${f(s.x)},${f(s.y)} V${f((s.y + e.y) / 2)} H${f(e.x)} V${f(e.y)}`
    default: {
      const [c1, c2] = curveControls(a)
      return `M${f(s.x)},${f(s.y)} C${f(c1.x)},${f(c1.y)} ${f(c2.x)},${f(c2.y)} ${f(e.x)},${f(e.y)}`
    }
  }
}

/**
 * A branch that gets thinner from `w0` at the parent to `w1` at the child,
 * as a filled outline. Orthogonal lines are not tapered.
 */
export function taperedPath(a: Attach, shape: LineShape, w0: number, w1: number): string {
  const { s, e } = a
  const [c1, c2] = shape === 'straight' ? [s, e] : curveControls(a)
  const steps = 18
  const left: Vec[] = []
  const right: Vec[] = []
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const u = 1 - t
    const p = {
      x: u * u * u * s.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * e.x,
      y: u * u * u * s.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * e.y,
    }
    const d = {
      x: 3 * u * u * (c1.x - s.x) + 6 * u * t * (c2.x - c1.x) + 3 * t * t * (e.x - c2.x),
      y: 3 * u * u * (c1.y - s.y) + 6 * u * t * (c2.y - c1.y) + 3 * t * t * (e.y - c2.y),
    }
    const len = Math.hypot(d.x, d.y) || 1
    const half = (w0 + (w1 - w0) * t) / 2
    left.push({ x: p.x - (d.y / len) * half, y: p.y + (d.x / len) * half })
    right.push({ x: p.x + (d.y / len) * half, y: p.y - (d.x / len) * half })
  }
  const pts = [...left, ...right.reverse()]
  return `M${pts.map((p) => `${f(p.x)},${f(p.y)}`).join(' L')} Z`
}

/** Point where the ray from the centre of `r` towards `toward` leaves the box, plus a gap. */
export function clipToRect(r: Rect, toward: Vec, gap = 4): Vec {
  const c = center(r)
  const dx = toward.x - c.x
  const dy = toward.y - c.y
  const len = Math.hypot(dx, dy)
  if (len === 0) return c
  const tx = dx === 0 ? Infinity : r.w / 2 / Math.abs(dx)
  const ty = dy === 0 ? Infinity : r.h / 2 / Math.abs(dy)
  const t = Math.min(tx, ty)
  return { x: c.x + dx * t + (dx / len) * gap, y: c.y + dy * t + (dy / len) * gap }
}

/** Cross-link between two boxes in the given line shape; returns path and label position. */
export function crossEdge(a: Rect, b: Rect, shape: LineShape = 'curved'): { d: string; mid: Vec } {
  const s = clipToRect(a, center(b))
  const e = clipToRect(b, center(a), 2)
  if (shape === 'straight') {
    return { d: `M${f(s.x)},${f(s.y)} L${f(e.x)},${f(e.y)}`, mid: { x: (s.x + e.x) / 2, y: (s.y + e.y) / 2 } }
  }
  if (shape === 'orthogonal') {
    // Simple elbow; routing around obstacles comes with the layout engine.
    const conn = attachPoints(a, b, false)
    return { d: linePath(conn, 'orthogonal'), mid: { x: (conn.s.x + conn.e.x) / 2, y: (conn.s.y + conn.e.y) / 2 } }
  }
  const mx = (s.x + e.x) / 2
  const my = (s.y + e.y) / 2
  const len = Math.hypot(e.x - s.x, e.y - s.y) || 1
  const bend = Math.min(48, len * 0.18)
  const cx = mx + (-(e.y - s.y) / len) * bend
  const cy = my + ((e.x - s.x) / len) * bend
  const mid = { x: 0.25 * s.x + 0.5 * cx + 0.25 * e.x, y: 0.25 * s.y + 0.5 * cy + 0.25 * e.y }
  return { d: `M${f(s.x)},${f(s.y)} Q${f(cx)},${f(cy)} ${f(e.x)},${f(e.y)}`, mid }
}

/** Kept for tests and simple callers: curved connector path. */
export function treeConnector(parent: Rect, child: Rect, childUnderlined: boolean): string {
  return linePath(attachPoints(parent, child, childUnderlined), 'curved')
}

/** Straight line between the borders of two boxes, along their centre line. */
export function radialLine(parent: Rect, child: Rect): string {
  const s = clipToRect(parent, center(child), 0)
  const e = clipToRect(child, center(parent), 0)
  return `M${f(s.x)},${f(s.y)} L${f(e.x)},${f(e.y)}`
}

/**
 * Fishbone: the bone from a main topic to the spine. Mirrors the layout
 * engine: the bone length is the distance from the topic to the spine, the
 * slant 45 % of it plus 20.
 */
export function fishBone(main: Rect, spineY: number, margin: number): { from: Vec; to: Vec } {
  const above = main.y + main.h / 2 < spineY
  const edgeY = above ? main.y + main.h : main.y
  const length = Math.abs(spineY - edgeY) - margin
  const from = { x: main.x + main.w / 2, y: edgeY }
  return { from, to: { x: from.x + length * 0.45 + 20, y: spineY } }
}

/** Point of a bone at height `y`. */
export function boneX(bone: { from: Vec; to: Vec }, y: number): number {
  const t = (y - bone.from.y) / (bone.to.y - bone.from.y || 1)
  return bone.from.x + t * (bone.to.x - bone.from.x)
}

export function polyline(points: Vec[]): string {
  return points.map((p, i) => `${i ? 'L' : 'M'}${f(p.x)},${f(p.y)}`).join(' ')
}

/**
 * Orthogonal route as a path; horizontal segments jump over vertical
 * segments of `others` (lines drawn before this one) with a small arc.
 */
export function routePath(points: Vec[], others: [Vec, Vec][], jump: number | null): string {
  if (!jump) return polyline(points)
  let d = `M${f(points[0].x)},${f(points[0].y)}`
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]
    const b = points[i]
    if (Math.abs(a.y - b.y) < 1e-6 && Math.abs(a.x - b.x) > 2 * jump) {
      const dir = Math.sign(b.x - a.x)
      const xs = others
        .filter(([p, q]) => Math.abs(p.x - q.x) < 1e-6 && Math.min(p.y, q.y) < a.y - 1e-6 && Math.max(p.y, q.y) > a.y + 1e-6)
        .map(([p]) => p.x)
        .filter((x) => (x - a.x) * dir > jump && (b.x - x) * dir > jump)
        .sort((x1, x2) => (x1 - x2) * dir)
      for (const x of xs) {
        d += ` L${f(x - dir * jump)},${f(a.y)} A${f(jump)},${f(jump)} 0 0 ${dir > 0 ? 1 : 0} ${f(x + dir * jump)},${f(a.y)}`
      }
    }
    d += ` L${f(b.x)},${f(b.y)}`
  }
  return d
}

/** Axis-aligned segments of a polyline. */
export function segments(points: Vec[]): [Vec, Vec][] {
  return points.slice(1).map((p, i) => [points[i], p])
}
