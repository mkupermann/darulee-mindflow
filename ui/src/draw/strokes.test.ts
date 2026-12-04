import { describe, expect, it } from 'vitest'
import type { Stroke } from '../generated/Stroke'
import { finishStroke, hasPressure, hitStroke, LOOKS, outline, simplify, simulatedPressure, strokeBounds, strokeOpacity, TOOLS, bristlePath } from './strokes'

/** Largest extent of an outline across the drawing direction (the path runs along x). */
function thickness(d: string, from: number, to: number): number {
  const nums = d.match(/-?\d+(\.\d+)?/g)!.map(Number)
  let lo = Infinity
  let hi = -Infinity
  for (let i = 0; i + 1 < nums.length; i += 2) {
    if (nums[i] < from || nums[i] > to) continue
    lo = Math.min(lo, nums[i + 1])
    hi = Math.max(hi, nums[i + 1])
  }
  return hi - lo
}

const line = (pressure: (i: number) => number, n = 40) => Array.from({ length: n }, (_, i) => [i * 5, 0, pressure(i)]).flat()

const stroke = (over: Partial<Stroke> = {}): Stroke => ({
  id: 's1',
  tool: 'pen',
  color: '#000000',
  width: 4,
  opacity: 1,
  layer: null,
  origin: { x: 100, y: 50 },
  points: [0, 0, 0.5, 40, 0, 0.5, 40, 30, 0.5],
  cut_ends: [false, false], nib: null,
  ...over,
})

describe('tools', () => {
  it('every tool has a look with widths that contain its default', () => {
    for (const tool of TOOLS) {
      const look = LOOKS[tool]
      expect(look.widths).toContain(look.width)
      expect(outline(line(() => 0.5), tool, look.width)).toMatch(/^M.*Z$/)
    }
    expect(TOOLS).toHaveLength(7)
  })

  it('the fountain pen swells with pressure by more than a factor of three', () => {
    const light = thickness(outline(line(() => 0.1), 'pen', 4), 60, 140)
    const firm = thickness(outline(line(() => 1), 'pen', 4), 60, 140)
    expect(firm / light).toBeGreaterThan(3)
  })

  it('the fineliner keeps its width whatever the pressure', () => {
    const light = thickness(outline(line(() => 0.1), 'fineliner', 2), 60, 140)
    const firm = thickness(outline(line(() => 1), 'fineliner', 2), 60, 140)
    expect(firm).toBeCloseTo(light, 1)
    expect(firm).toBeCloseTo(2, 0)
  })

  it('a single point gives a dot', () => {
    expect(outline([0, 0, 0.5], 'fineliner', 4)).toMatch(/^M.*Z$/)
  })

  it('a light hand fades pencil and airbrush, not the fineliner', () => {
    const light = [0, 0, 0.1, 10, 0, 0.1]
    const firm = [0, 0, 0.9, 10, 0, 0.9]
    for (const tool of ['pencil', 'airbrush'] as const) {
      expect(strokeOpacity({ tool, opacity: 1, points: light })).toBeLessThan(strokeOpacity({ tool, opacity: 1, points: firm }))
    }
    expect(strokeOpacity({ tool: 'fineliner', opacity: 1, points: light })).toBe(1)
    expect(strokeOpacity({ tool: 'marker', opacity: 1, points: firm })).toBeLessThan(0.6)
  })
})

describe('input', () => {
  it('pressure is real for a pen, made up for mouse and plain touch', () => {
    expect(hasPressure('pen', 0.5)).toBe(true)
    expect(hasPressure('mouse', 0.5)).toBe(false)
    expect(hasPressure('touch', 1)).toBe(false)
    expect(hasPressure('touch', 0)).toBe(false)
    expect(hasPressure('touch', 0.37)).toBe(true)
  })

  it('simulated pressure drops with speed and stays within bounds', () => {
    let slow = 0.5
    let fast = 0.5
    for (let i = 0; i < 30; i++) {
      slow = simulatedPressure(slow, 0.5)
      fast = simulatedPressure(fast, 40)
    }
    expect(slow).toBeGreaterThan(0.8)
    expect(fast).toBeLessThan(0.3)
    expect(fast).toBeGreaterThanOrEqual(0.05)
    expect(slow).toBeLessThanOrEqual(1)
  })

  it('simplify drops points on a straight line but keeps corners and pressure changes', () => {
    const straight = line(() => 0.5)
    expect(simplify(straight, 0.5)).toEqual([0, 0, 0.5, 195, 0, 0.5])
    const corner = [0, 0, 0.5, 50, 0, 0.5, 100, 0, 0.5, 100, 50, 0.5, 100, 100, 0.5]
    expect(simplify(corner, 0.5)).toEqual([0, 0, 0.5, 100, 0, 0.5, 100, 100, 0.5])
    const swell = [0, 0, 0.1, 50, 0, 1, 100, 0, 0.1]
    expect(simplify(swell, 0.5)).toHaveLength(9)
  })

  it('a finished stroke is stored relative to its first point, rounded', () => {
    const { origin, points } = finishStroke([1000.123, -500.456, 0.5, 1010.123, -500.456, 0.777, 1010.123, -480.456, 2], 0.1)
    expect(origin).toEqual({ x: 1000.12, y: -500.46 })
    expect(points.slice(0, 3)).toEqual([0, 0, 0.5])
    expect(points[5]).toBe(0.78)
    expect(points[8]).toBe(1)
    expect(points).toHaveLength(9)
  })
})

describe('geometry', () => {
  it('bounds include the tip, and more for the soft airbrush', () => {
    const b = strokeBounds(stroke())
    expect(b.x).toBeCloseTo(100 - 2.4)
    expect(b.w).toBeCloseTo(40 + 4.8)
    expect(b.h).toBeCloseTo(30 + 4.8)
    expect(strokeBounds(stroke({ tool: 'airbrush' })).w).toBeGreaterThan(b.w)
  })

  it('hit test follows the path', () => {
    const s = stroke()
    expect(hitStroke(s, { x: 120, y: 51 }, 2)).toBe(true)
    expect(hitStroke(s, { x: 140, y: 70 }, 2)).toBe(true)
    expect(hitStroke(s, { x: 120, y: 70 }, 2)).toBe(false)
    expect(hitStroke(stroke({ points: [0, 0, 0.5] }), { x: 101, y: 51 }, 2)).toBe(true)
  })
})

describe('shaped tips', () => {
  const box = (d: string) => {
    const nums = (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number)
    const xs = nums.filter((_, i) => i % 2 === 0)
    const ys = nums.filter((_, i) => i % 2 === 1)
    return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }
  }
  const horizontal = Array.from({ length: 40 }, (_, i) => [i * 5, 0, 0.8]).flat()
  const vertical = Array.from({ length: 40 }, (_, i) => [0, i * 5, 0.8]).flat()

  it('a flat nib is fine along its broad side and broad across it', () => {
    const nib = { angle: 0, roundness: 0.15 }
    const along = box(outline(horizontal, 'marker', 20, true, [false, false], nib)).h
    const across = box(outline(vertical, 'marker', 20, true, [false, false], nib)).w
    expect(along).toBeLessThan(6)
    expect(across).toBeGreaterThan(16)
  })

  it('turning the nib swaps broad and fine', () => {
    const nib = { angle: 90, roundness: 0.15 }
    expect(box(outline(horizontal, 'marker', 20, true, [false, false], nib)).h).toBeGreaterThan(16)
    expect(box(outline(vertical, 'marker', 20, true, [false, false], nib)).w).toBeLessThan(6)
  })

  it('negative control: a round tip is equally wide both ways', () => {
    const along = box(outline(horizontal, 'marker', 20, true, [false, false], { angle: 0, roundness: 1 })).h
    const across = box(outline(vertical, 'marker', 20, true, [false, false], { angle: 0, roundness: 1 })).w
    expect(Math.abs(along - across)).toBeLessThan(1)
  })

  it('a dot with a nib is the tip itself, and a brush has its bristles', () => {
    expect(outline([0, 0, 0.5], 'pen', 8, true, [false, false], { angle: 30, roundness: 0.3 })).toMatch(/^M.*Z$/)
    const b = bristlePath(horizontal, 12, 0.3, 0.3)
    expect(b).toMatch(/^M.*Z$/)
    // Shifted sideways: the bristle lies off the middle line.
    expect(box(b).h).toBeLessThan(12)
  })
})
