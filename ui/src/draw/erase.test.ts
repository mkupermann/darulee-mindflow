import { describe, expect, it } from 'vitest'
import { cutStroke, inLasso, insidePolygon, resample } from './erase'

const line = { origin: { x: 100, y: 50 }, points: [0, 0, 0.2, 200, 0, 1], width: 4, cut_ends: [false, false] as [boolean, boolean] }

describe('partial erasing', () => {
  it('resampling keeps the ends and interpolates the pressure', () => {
    const pts = resample([0, 0, 0, 10, 0, 1], 2.5)
    expect(pts.length / 3).toBe(5)
    expect(pts.slice(-3)).toEqual([10, 0, 1])
    expect(pts[8]).toBeCloseTo(0.5)
  })

  it('a stroke the eraser does not reach stays as it is', () => {
    expect(cutStroke(line, [{ x: 200, y: 120 }], 10, 0.5)).toBeNull()
  })

  it('crossing the middle leaves two parts with blunt ends at the cut', () => {
    const pieces = cutStroke(line, [{ x: 200, y: 20 }, { x: 200, y: 80 }], 10, 0.5)!
    expect(pieces).toHaveLength(2)
    const [left, right] = pieces
    expect(left.cut).toEqual([false, true])
    expect(right.cut).toEqual([true, false])
    // Each part ends where the eraser plus half the stroke width began.
    const leftEnd = left.points[left.points.length - 3]
    const rightStart = right.points[0]
    expect(leftEnd).toBeLessThan(100 - 10 - 2 + 1)
    expect(leftEnd).toBeGreaterThan(100 - 10 - 2 - 6)
    expect(rightStart).toBeGreaterThan(100 + 10 + 2 - 1)
    expect(rightStart).toBeLessThan(100 + 10 + 2 + 6)
    // The outer ends keep their place and pressure.
    expect(left.points.slice(0, 3)).toEqual([0, 0, 0.2])
    expect(right.points.slice(-3)).toEqual([200, 0, 1])
    // A straight part needs only its two ends again.
    expect(left.points.length).toBe(6)
  })

  it('erasing an end leaves one part, cut at the inner end', () => {
    const pieces = cutStroke(line, [{ x: 300, y: 50 }], 30, 0.5)!
    expect(pieces).toHaveLength(1)
    expect(pieces[0].cut).toEqual([false, true])
  })

  it('cuts already made stay blunt when a part is cut again', () => {
    const part = { ...line, cut_ends: [true, false] as [boolean, boolean] }
    const pieces = cutStroke(part, [{ x: 300, y: 50 }], 30, 0.5)!
    expect(pieces[0].cut).toEqual([true, true])
  })

  it('erasing everything leaves nothing; a dot goes when touched', () => {
    expect(cutStroke(line, [{ x: 50, y: 50 }, { x: 350, y: 50 }], 10, 0.5)).toEqual([])
    expect(cutStroke({ ...line, points: [0, 0, 0.5] }, [{ x: 101, y: 50 }], 4, 0.5)).toEqual([])
    expect(cutStroke({ ...line, points: [0, 0, 0.5] }, [{ x: 160, y: 50 }], 4, 0.5)).toBeNull()
  })

  it('wide strokes are cut where the eraser touches their edge', () => {
    const wide = { ...line, width: 40 }
    expect(cutStroke(wide, [{ x: 200, y: 50 + 25 }], 8, 0.5)).not.toBeNull()
    expect(cutStroke(line, [{ x: 200, y: 50 + 25 }], 8, 0.5)).toBeNull()
  })
})

describe('lasso', () => {
  const square = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 100 },
    { x: 0, y: 100 },
  ]
  it('points inside a polygon, also a concave one', () => {
    expect(insidePolygon(50, 50, square)).toBe(true)
    expect(insidePolygon(150, 50, square)).toBe(false)
    const u = [
      { x: 0, y: 0 },
      { x: 30, y: 0 },
      { x: 30, y: 70 },
      { x: 70, y: 70 },
      { x: 70, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
    ]
    expect(insidePolygon(50, 30, u)).toBe(false)
    expect(insidePolygon(50, 85, u)).toBe(true)
  })

  it('a stroke is caught when at least half of it lies inside', () => {
    const s = (x: number) => ({ origin: { x, y: 50 }, points: [0, 0, 0.5, 20, 0, 0.5, 40, 0, 0.5, 60, 0, 0.5] })
    expect(inLasso(s(10), square)).toBe(true)
    expect(inLasso(s(60), square)).toBe(true)
    expect(inLasso(s(80), square)).toBe(false)
    expect(inLasso(s(10), square.slice(0, 2))).toBe(false)
  })
})
