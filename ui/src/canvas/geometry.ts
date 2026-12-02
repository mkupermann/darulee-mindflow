import type { Rect, Vec } from './viewport'

export const center = (r: Rect): Vec => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 })

/**
 * Curved connector from a parent box to a child box (screen coordinates).
 * Horizontal branches leave the parent's side and enter the child's near side;
 * for underlined (deep) children they meet the end of the underline.
 */
export function treeConnector(parent: Rect, child: Rect, childUnderlined: boolean): string {
  const p = center(parent)
  const c = center(child)
  const dx = c.x - p.x
  const dy = c.y - p.y
  const overlapX = Math.abs(dx) < (parent.w + child.w) / 2

  if (overlapX && Math.abs(dy) > 0) {
    // Mostly vertical: connect bottom/top edges.
    const down = dy > 0 ? 1 : -1
    const s = { x: p.x, y: p.y + (down * parent.h) / 2 }
    const e = { x: c.x, y: c.y - (down * child.h) / 2 }
    const k = Math.abs(e.y - s.y) / 2
    return `M${f(s.x)},${f(s.y)} C${f(s.x)},${f(s.y + down * k)} ${f(e.x)},${f(e.y - down * k)} ${f(e.x)},${f(e.y)}`
  }

  const side = dx >= 0 ? 1 : -1
  const s = { x: p.x + (side * parent.w) / 2, y: p.y }
  const e = { x: c.x - (side * child.w) / 2, y: childUnderlined ? child.y + child.h : c.y }
  const k = Math.max(Math.abs(e.x - s.x) / 2, 8)
  return `M${f(s.x)},${f(s.y)} C${f(s.x + side * k)},${f(s.y)} ${f(e.x - side * k)},${f(e.y)} ${f(e.x)},${f(e.y)}`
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

/** Gently curved cross-link between two boxes; returns path and label position. */
export function crossEdge(a: Rect, b: Rect): { d: string; mid: Vec } {
  const s = clipToRect(a, center(b))
  const e = clipToRect(b, center(a), 6)
  const mx = (s.x + e.x) / 2
  const my = (s.y + e.y) / 2
  const len = Math.hypot(e.x - s.x, e.y - s.y) || 1
  const bend = Math.min(48, len * 0.18)
  const cx = mx + (-(e.y - s.y) / len) * bend
  const cy = my + ((e.x - s.x) / len) * bend
  // Point on the quadratic curve at t = 0.5.
  const mid = { x: 0.25 * s.x + 0.5 * cx + 0.25 * e.x, y: 0.25 * s.y + 0.5 * cy + 0.25 * e.y }
  return { d: `M${f(s.x)},${f(s.y)} Q${f(cx)},${f(cy)} ${f(e.x)},${f(e.y)}`, mid }
}

const f = (n: number) => (Math.round(n * 100) / 100).toString()
