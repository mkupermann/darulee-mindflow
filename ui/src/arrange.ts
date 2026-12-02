import type { Rect } from './canvas/viewport'

export type AlignMode = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom' | 'distribute_h' | 'distribute_v'

export const ALIGN_MODES: AlignMode[] = ['left', 'center', 'right', 'top', 'middle', 'bottom', 'distribute_h', 'distribute_v']

/**
 * New centre positions that align the boxes to their common edge or middle,
 * or space them evenly (equal gaps between neighbours; the outer two stay).
 * Only boxes that actually move are returned.
 */
export function arrangeBoxes(boxes: { id: string; rect: Rect }[], mode: AlignMode): { node: string; position: { x: number; y: number } }[] {
  if (boxes.length < 2) return []
  const rs = boxes.map((b) => b.rect)
  const x0 = Math.min(...rs.map((r) => r.x))
  const x1 = Math.max(...rs.map((r) => r.x + r.w))
  const y0 = Math.min(...rs.map((r) => r.y))
  const y1 = Math.max(...rs.map((r) => r.y + r.h))
  const target = new Map<string, { x: number; y: number }>()
  for (const { id, rect: r } of boxes) {
    const c = { x: r.x + r.w / 2, y: r.y + r.h / 2 }
    if (mode === 'left') c.x = x0 + r.w / 2
    if (mode === 'right') c.x = x1 - r.w / 2
    if (mode === 'center') c.x = (x0 + x1) / 2
    if (mode === 'top') c.y = y0 + r.h / 2
    if (mode === 'bottom') c.y = y1 - r.h / 2
    if (mode === 'middle') c.y = (y0 + y1) / 2
    target.set(id, c)
  }
  if (mode === 'distribute_h' || mode === 'distribute_v') {
    if (boxes.length < 3) return []
    const h = mode === 'distribute_h'
    const start = (r: Rect) => (h ? r.x : r.y)
    const size = (r: Rect) => (h ? r.w : r.h)
    const sorted = [...boxes].sort((a, b) => start(a.rect) + size(a.rect) / 2 - (start(b.rect) + size(b.rect) / 2))
    const total = sorted.reduce((sum, b) => sum + size(b.rect), 0)
    const gap = ((h ? x1 - x0 : y1 - y0) - total) / (sorted.length - 1)
    let at = h ? x0 : y0
    for (const b of sorted) {
      const c = target.get(b.id)!
      if (h) c.x = at + b.rect.w / 2
      else c.y = at + b.rect.h / 2
      at += size(b.rect) + gap
    }
  }
  return boxes
    .map(({ id, rect: r }) => ({ node: id, position: target.get(id)!, was: { x: r.x + r.w / 2, y: r.y + r.h / 2 } }))
    .filter((m) => Math.abs(m.position.x - m.was.x) > 1e-6 || Math.abs(m.position.y - m.was.y) > 1e-6)
    .map(({ node, position }) => ({ node, position }))
}
