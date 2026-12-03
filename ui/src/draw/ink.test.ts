import { describe, expect, it } from 'vitest'
import { OneEuro, predict, stabilizer, tiltOf, withTilt, writes } from './ink'

describe('stabilizer', () => {
  it('calms a trembling hand at rest', () => {
    const f = new OneEuro(1.2, 0.008)
    // Holding still at 100 with ±2 px tremble, one event every 8 ms.
    const out: number[] = []
    for (let i = 0; i < 120; i++) out.push(f.filter(100 + (i % 2 ? 2 : -2), i * 8))
    const tail = out.slice(60)
    const spread = Math.max(...tail) - Math.min(...tail)
    expect(spread).toBeLessThan(1.2) // input spread is 4
  })

  it('follows a fast stroke with little lag', () => {
    const f = new OneEuro(1.2, 0.008)
    let last = 0
    // 3 px per millisecond, as in a quick letter.
    for (let i = 0; i <= 40; i++) last = f.filter(i * 24, i * 8)
    expect(960 - last).toBeLessThan(40)
  })

  it('negative control: without the filter the tremble stays', () => {
    expect(stabilizer('off')).toBeNull()
    const s = stabilizer('strong')!
    expect(s.x.filter(5, 0)).toBe(5)
  })
})

describe('tilt', () => {
  it('reads Safari altitude and the tilt angles of other systems', () => {
    expect(tiltOf({ pointerType: 'pen', altitudeAngle: Math.PI / 2 })).toBeNull() // upright: nothing to say
    expect(tiltOf({ pointerType: 'pen', altitudeAngle: Math.PI / 4 })).toBeCloseTo(0.5)
    expect(tiltOf({ pointerType: 'pen', tiltX: 45, tiltY: 0 })).toBeCloseTo(0.5)
    expect(tiltOf({ pointerType: 'pen', tiltX: 0, tiltY: 0 })).toBeNull()
    expect(tiltOf({ pointerType: 'mouse', tiltX: 45 })).toBeNull()
  })

  it('a flat pencil shades broader, a fountain pen does not change', () => {
    expect(withTilt('pencil', 0.4, 0.9)).toBeGreaterThan(0.6)
    expect(withTilt('pencil', 0.4, 0.1)).toBe(0.4)
    expect(withTilt('pen', 0.4, 0.9)).toBe(0.4)
    expect(withTilt('pencil', 0.9, 1)).toBe(1)
    expect(withTilt('pencil', 0.4, null)).toBe(0.4)
  })
})

describe('prediction', () => {
  it('continues the last step, limited', () => {
    expect(predict([0, 0, 0.5, 2, 0, 0.5, 4, 0, 0.6], 10)).toEqual([6, 0, 0.6])
    const far = predict([0, 0, 0.5, 50, 0, 0.5, 100, 0, 0.5], 10)
    expect(far[0]).toBeCloseTo(110)
    expect(predict([0, 0, 0.5, 1, 0, 0.5], 10)).toEqual([])
  })
  it('marker and airbrush highlight, the rest writes', () => {
    expect(writes('pen')).toBe(true)
    expect(writes('marker')).toBe(false)
    expect(writes('airbrush')).toBe(false)
  })
})
