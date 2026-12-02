import type { ShapeKind } from '../generated/ShapeKind'

/**
 * Shape geometry. Given the size of the content box (text, badges and
 * padding), `outerSize` returns the shape's size so the content fits inside;
 * `shapePath` draws the outline in local coordinates (0..w, 0..h).
 */

export interface ShapeBox {
  w: number
  h: number
  /** Vertical shift of the content centre relative to the shape centre. */
  dy: number
}

const CYL = (w: number) => Math.min(14, w * 0.12)
const TAIL = 14

export function outerSize(shape: ShapeKind, cw: number, ch: number): ShapeBox {
  switch (shape) {
    case 'ellipse':
      return { w: cw * 1.25, h: ch * 1.4, dy: 0 }
    case 'diamond':
      return { w: cw * 1.7, h: ch * 2.2, dy: 0 }
    case 'hexagon':
      return { w: cw + ch * 0.7, h: ch, dy: 0 }
    case 'parallelogram':
      return { w: cw + ch * 0.5, h: ch, dy: 0 }
    case 'cylinder': {
      const ry = CYL(cw)
      return { w: cw, h: ch + ry * 2, dy: ry / 2 }
    }
    case 'document':
      return { w: cw, h: ch * 1.2, dy: -ch * 0.05 }
    case 'cloud':
      return { w: cw * 1.35, h: ch * 1.6, dy: 0 }
    case 'speech_bubble':
      return { w: cw, h: ch + TAIL, dy: -TAIL / 2 }
    case 'star':
      return { w: cw * 1.9, h: ch * 2.6, dy: ch * 0.1 }
    case 'arrow': {
      const h = ch / 0.7
      return { w: cw + h * 0.45, h, dy: 0 }
    }
    default:
      return { w: cw, h: ch, dy: 0 }
  }
}

const f = (n: number) => Math.round(n * 100) / 100

function poly(points: [number, number][]): string {
  return `M${points.map(([x, y]) => `${f(x)},${f(y)}`).join(' L')} Z`
}

function roundedRect(w: number, h: number, r: number): string {
  r = Math.max(0, Math.min(r, w / 2, h / 2))
  if (r === 0) return `M0,0 H${f(w)} V${f(h)} H0 Z`
  return `M${f(r)},0 H${f(w - r)} A${f(r)},${f(r)} 0 0 1 ${f(w)},${f(r)} V${f(h - r)} A${f(r)},${f(r)} 0 0 1 ${f(w - r)},${f(h)} H${f(r)} A${f(r)},${f(r)} 0 0 1 0,${f(h - r)} V${f(r)} A${f(r)},${f(r)} 0 0 1 ${f(r)},0 Z`
}

/** Outline path. For `underline` and `plain` this is the (invisible) hit area. */
export function shapePath(shape: ShapeKind, w: number, h: number, radius: number): string {
  switch (shape) {
    case 'rectangle':
      return roundedRect(w, h, 0)
    case 'ellipse':
      return `M0,${f(h / 2)} A${f(w / 2)},${f(h / 2)} 0 1 1 ${f(w)},${f(h / 2)} A${f(w / 2)},${f(h / 2)} 0 1 1 0,${f(h / 2)} Z`
    case 'diamond':
      return poly([[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]])
    case 'hexagon': {
      const i = Math.min(h * 0.35, w / 3)
      return poly([[i, 0], [w - i, 0], [w, h / 2], [w - i, h], [i, h], [0, h / 2]])
    }
    case 'parallelogram': {
      const s = Math.min(h * 0.5, w / 3)
      return poly([[s, 0], [w, 0], [w - s, h], [0, h]])
    }
    case 'cylinder': {
      const ry = CYL(w)
      const rx = w / 2
      return `M0,${f(ry)} A${f(rx)},${f(ry)} 0 0 1 ${f(w)},${f(ry)} V${f(h - ry)} A${f(rx)},${f(ry)} 0 0 1 0,${f(h - ry)} Z M0,${f(ry)} A${f(rx)},${f(ry)} 0 0 0 ${f(w)},${f(ry)}`
    }
    case 'document': {
      const a = h * 0.1
      return `M0,0 H${f(w)} V${f(h - a)} C${f(w * 0.75)},${f(h - 3 * a)} ${f(w * 0.25)},${f(h + a)} 0,${f(h - a)} Z`
    }
    case 'cloud': {
      // Bumps around an ellipse.
      const cx = w / 2
      const cy = h / 2
      const n = 9
      const pts: [number, number][] = []
      for (let i = 0; i < n; i++) {
        const t = (i / n) * Math.PI * 2 - Math.PI / 2
        pts.push([cx + Math.cos(t) * w * 0.42, cy + Math.sin(t) * h * 0.38])
      }
      let d = `M${f(pts[0][0])},${f(pts[0][1])}`
      for (let i = 0; i < n; i++) {
        const [x1, y1] = pts[i]
        const [x2, y2] = pts[(i + 1) % n]
        const r = Math.hypot(x2 - x1, y2 - y1) * 0.62
        d += ` A${f(r)},${f(r)} 0 0 1 ${f(x2)},${f(y2)}`
      }
      return d + ' Z'
    }
    case 'speech_bubble': {
      const b = h - TAIL
      const r = Math.min(radius, w / 2, b / 2)
      return `M${f(r)},0 H${f(w - r)} A${f(r)},${f(r)} 0 0 1 ${f(w)},${f(r)} V${f(b - r)} A${f(r)},${f(r)} 0 0 1 ${f(w - r)},${f(b)} H${f(Math.min(w * 0.4, 48))} L${f(Math.min(w * 0.18, 18))},${f(h)} L${f(Math.min(w * 0.25, 28))},${f(b)} H${f(r)} A${f(r)},${f(r)} 0 0 1 0,${f(b - r)} V${f(r)} A${f(r)},${f(r)} 0 0 1 ${f(r)},0 Z`
    }
    case 'star': {
      const pts: [number, number][] = []
      for (let i = 0; i < 10; i++) {
        const t = (i / 10) * Math.PI * 2 - Math.PI / 2
        const k = i % 2 === 0 ? 1 : 0.48
        pts.push([w / 2 + Math.cos(t) * (w / 2) * k, h * 0.55 + Math.sin(t) * (h * 0.55) * k])
      }
      return poly(pts)
    }
    case 'arrow': {
      const head = h * 0.45
      return poly([[0, h * 0.15], [w - head, h * 0.15], [w - head, 0], [w, h / 2], [w - head, h], [w - head, h * 0.85], [0, h * 0.85]])
    }
    case 'note': {
      const c = Math.min(14, w / 4, h / 3)
      return `M0,0 H${f(w - c)} L${f(w)},${f(c)} V${f(h)} H0 Z M${f(w - c)},0 V${f(c)} H${f(w)}`
    }
    case 'underline':
    case 'plain':
    case 'rounded_rectangle':
    default:
      return roundedRect(w, h, radius)
  }
}

/** Shapes whose outline is not drawn (text-only styles). */
export const OUTLINELESS: ShapeKind[] = ['underline', 'plain']
