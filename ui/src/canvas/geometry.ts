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

// ---- anchors (12, 3, 6, 9 o'clock and centre) -------------------------------

export type Side = 'top' | 'right' | 'bottom' | 'left'
export type AnchorKind = Side | 'center'

export const ANCHORS: AnchorKind[] = ['center', 'top', 'right', 'bottom', 'left']

export function anchorPoint(r: Rect, a: AnchorKind): Vec {
  switch (a) {
    case 'top':
      return { x: r.x + r.w / 2, y: r.y }
    case 'right':
      return { x: r.x + r.w, y: r.y + r.h / 2 }
    case 'bottom':
      return { x: r.x + r.w / 2, y: r.y + r.h }
    case 'left':
      return { x: r.x, y: r.y + r.h / 2 }
    default:
      return center(r)
  }
}

const NORMAL: Record<Side, Vec> = { top: { x: 0, y: -1 }, right: { x: 1, y: 0 }, bottom: { x: 0, y: 1 }, left: { x: -1, y: 0 } }

/** Facing sides of two boxes, chosen by the dominant direction between them. */
export function facingSides(a: Rect, b: Rect): [Side, Side] {
  const ca = center(a)
  const cb = center(b)
  const dx = cb.x - ca.x
  const dy = cb.y - ca.y
  // Compare gaps rather than centre distances, so stacked boxes connect vertically.
  const gapX = Math.abs(dx) - (a.w + b.w) / 2
  const gapY = Math.abs(dy) - (a.h + b.h) / 2
  if (gapX >= gapY) return dx >= 0 ? ['right', 'left'] : ['left', 'right']
  return dy >= 0 ? ['bottom', 'top'] : ['top', 'bottom']
}

/**
 * A connection between two boxes. Side anchors fix where the line meets a
 * box; `center` points at the middle and ends at the border; `null` picks
 * the facing sides automatically.
 */
export function anchoredEdge(
  a: Rect,
  b: Rect,
  shape: LineShape,
  sa: AnchorKind | null,
  ta: AnchorKind | null,
): { d: string; mid: Vec; s: Vec; e: Vec } {
  const [autoA, autoB] = facingSides(a, b)
  const sideA = sa ?? autoA
  const sideB = ta ?? autoB
  const s = sideA === 'center' ? clipToRect(a, sideB === 'center' ? center(b) : anchorPoint(b, sideB), 0) : anchorPoint(a, sideA)
  const e = sideB === 'center' ? clipToRect(b, s, 2) : anchorPoint(b, sideB)
  const len = Math.hypot(e.x - s.x, e.y - s.y) || 1
  const unit = { x: (e.x - s.x) / len, y: (e.y - s.y) / len }
  const na = sideA === 'center' ? unit : NORMAL[sideA]
  const nb = sideB === 'center' ? { x: -unit.x, y: -unit.y } : NORMAL[sideB]

  if (shape === 'straight') return { d: `M${f(s.x)},${f(s.y)} L${f(e.x)},${f(e.y)}`, mid: { x: (s.x + e.x) / 2, y: (s.y + e.y) / 2 }, s, e }
  if (shape === 'orthogonal') {
    // Leave and enter along the anchors' normals, one bend in between when possible.
    const p1 = { x: s.x + na.x * 16, y: s.y + na.y * 16 }
    const p2 = { x: e.x + nb.x * 16, y: e.y + nb.y * 16 }
    const horizontalFirst = Math.abs(na.x) > Math.abs(na.y)
    const mid1 = horizontalFirst ? { x: (p1.x + p2.x) / 2, y: p1.y } : { x: p1.x, y: (p1.y + p2.y) / 2 }
    const mid2 = horizontalFirst ? { x: (p1.x + p2.x) / 2, y: p2.y } : { x: p2.x, y: (p1.y + p2.y) / 2 }
    const pts = [s, p1, mid1, mid2, p2, e]
    return { d: polyline(pts), mid: { x: (mid1.x + mid2.x) / 2, y: (mid1.y + mid2.y) / 2 }, s, e }
  }
  const k = Math.max(24, len * 0.4)
  const c1 = { x: s.x + na.x * k, y: s.y + na.y * k }
  const c2 = { x: e.x + nb.x * k, y: e.y + nb.y * k }
  const mid = {
    x: 0.125 * s.x + 0.375 * c1.x + 0.375 * c2.x + 0.125 * e.x,
    y: 0.125 * s.y + 0.375 * c1.y + 0.375 * c2.y + 0.125 * e.y,
  }
  return { d: `M${f(s.x)},${f(s.y)} C${f(c1.x)},${f(c1.y)} ${f(c2.x)},${f(c2.y)} ${f(e.x)},${f(e.y)}`, mid, s, e }
}

/** The anchor of `r` nearest to `p`, if within `radius`. */
/**
 * The topic a dragged topic is dropped onto. Directly under the pointer wins.
 * With `near` (screen-independent world distance) a topic close to the pointer
 * or clearly covered by the dragged box counts too: nobody aims at a 25 px
 * line of text exactly, and a miss must not silently leave the topic where it hangs.
 */
export function dropTargetAt<T extends { id: string } & Rect>(candidates: T[], point: Vec, dragged: Rect | null, near: number): string | null {
  const inside = (r: Rect, m = 0) => point.x >= r.x - m && point.x <= r.x + r.w + m && point.y >= r.y - m && point.y <= r.y + r.h + m
  // Later topics are drawn on top.
  for (let i = candidates.length - 1; i >= 0; i--) if (inside(candidates[i])) return candidates[i].id
  if (near <= 0) return null
  let best: string | null = null
  let bestDistance = Infinity
  for (const c of candidates) {
    if (!inside(c, near)) continue
    const dx = Math.max(c.x - point.x, 0, point.x - (c.x + c.w))
    const dy = Math.max(c.y - point.y, 0, point.y - (c.y + c.h))
    const d = Math.hypot(dx, dy)
    if (d < bestDistance) {
      bestDistance = d
      best = c.id
    }
  }
  if (best || !dragged) return best
  let bestCover = 0
  for (const c of candidates) {
    const w = Math.min(c.x + c.w, dragged.x + dragged.w) - Math.max(c.x, dragged.x)
    const h = Math.min(c.y + c.h, dragged.y + dragged.h) - Math.max(c.y, dragged.y)
    if (w <= 0 || h <= 0) continue
    // Share of the smaller of the two boxes that is covered.
    const cover = (w * h) / Math.min(c.w * c.h, dragged.w * dragged.h)
    if (cover >= 0.35 && cover > bestCover) {
      bestCover = cover
      best = c.id
    }
  }
  return best
}

export function nearestAnchor(r: Rect, p: Vec, radius: number): AnchorKind | null {
  let best: AnchorKind | null = null
  let dist = radius
  for (const a of ANCHORS) {
    const q = anchorPoint(r, a)
    const d = Math.hypot(q.x - p.x, q.y - p.y)
    if (d <= dist) {
      dist = d
      best = a
    }
  }
  return best
}

// ---- snapping while dragging -----------------------------------------------

export interface Guide {
  axis: 'x' | 'y'
  /** Position of the guide line. */
  at: number
  /** Extent along the other axis. */
  from: number
  to: number
}

/**
 * Snaps a moved box to the left/centre/right and top/centre/bottom lines of
 * other boxes within `threshold`. Returns the correction and the guides to draw.
 */
export function snapBox(moved: Rect, others: Rect[], threshold: number): { dx: number; dy: number; guides: Guide[] } {
  const xs = (r: Rect) => [r.x, r.x + r.w / 2, r.x + r.w]
  const ys = (r: Rect) => [r.y, r.y + r.h / 2, r.y + r.h]
  let bestX: { d: number; at: number } | null = null
  let bestY: { d: number; at: number } | null = null
  for (const o of others) {
    for (const mx of xs(moved))
      for (const ox of xs(o)) {
        const d = ox - mx
        if (Math.abs(d) <= threshold && (!bestX || Math.abs(d) < Math.abs(bestX.d))) bestX = { d, at: ox }
      }
    for (const my of ys(moved))
      for (const oy of ys(o)) {
        const d = oy - my
        if (Math.abs(d) <= threshold && (!bestY || Math.abs(d) < Math.abs(bestY.d))) bestY = { d, at: oy }
      }
  }
  const dx = bestX?.d ?? 0
  const dy = bestY?.d ?? 0
  const placed = { ...moved, x: moved.x + dx, y: moved.y + dy }
  const guides: Guide[] = []
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-6
  if (bestX) {
    const aligned = others.filter((o) => xs(o).some((v) => near(v, bestX!.at)))
    const all = [placed, ...aligned]
    guides.push({ axis: 'x', at: bestX.at, from: Math.min(...all.map((r) => r.y)), to: Math.max(...all.map((r) => r.y + r.h)) })
  }
  if (bestY) {
    const aligned = others.filter((o) => ys(o).some((v) => near(v, bestY!.at)))
    const all = [placed, ...aligned]
    guides.push({ axis: 'y', at: bestY.at, from: Math.min(...all.map((r) => r.x)), to: Math.max(...all.map((r) => r.x + r.w)) })
  }
  return { dx, dy, guides }
}
