import { describe, expect, it } from 'vitest'
import type { Stroke } from '../generated/Stroke'
import { apply, cornerScale, relativeTo, reshape, rotateAbout, scaleAbout, scaleOf } from './transform'

const s: Stroke = { id: 'a', tool: 'pen', color: '#000000', width: 2, opacity: 1, layer: null, origin: { x: 10, y: 10 }, points: [0, 0, 0.5, 10, 0, 0.7], cut_ends: [false, false], nib: null }

describe('stroke transform', () => {
  it('scaling keeps the anchor and doubles the stroke, tip included', () => {
    const m = scaleAbout({ x: 0, y: 0 }, 2)
    const r = reshape(s, m)
    expect(r.origin).toEqual({ x: 20, y: 20 })
    expect(r.points).toEqual([0, 0, 0.5, 20, 0, 0.7])
    expect(r.width).toBe(4)
    expect(apply(m, { x: 0, y: 0 })).toEqual({ x: 0, y: 0 })
  })

  it('rotating a quarter turn about the centre keeps the size', () => {
    const m = rotateAbout({ x: 15, y: 10 }, Math.PI / 2)
    const r = reshape(s, m)
    // The end point (20,10) goes to (15,15).
    expect(r.origin.x + r.points[3]).toBeCloseTo(15)
    expect(r.origin.y + r.points[4]).toBeCloseTo(15)
    expect(scaleOf(m)).toBeCloseTo(1)
    expect(r.width).toBe(2)
  })

  it('a corner dragged outward grows, inward shrinks, never flips', () => {
    const anchor = { x: 0, y: 0 }
    expect(cornerScale(anchor, { x: 100, y: 100 }, { x: 150, y: 150 })).toBeCloseTo(1.5)
    expect(cornerScale(anchor, { x: 100, y: 100 }, { x: 50, y: 50 })).toBeCloseTo(0.5)
    expect(cornerScale(anchor, { x: 100, y: 100 }, { x: -50, y: -50 })).toBe(0.05)
  })

  it('the relative form maps the same points measured from a base', () => {
    const m = rotateAbout({ x: 3, y: 4 }, 0.7)
    const base = { x: 4096, y: -4096 }
    const rel = relativeTo(m, base)
    const p = { x: 4100, y: -4090 }
    const world = apply(m, p)
    const viaRel = apply(rel, { x: p.x - base.x, y: p.y - base.y })
    expect(viaRel.x + base.x).toBeCloseTo(world.x)
    expect(viaRel.y + base.y).toBeCloseTo(world.y)
  })
})
