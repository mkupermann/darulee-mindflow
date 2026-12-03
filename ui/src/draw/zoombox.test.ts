import { describe, expect, it } from 'vitest'
import type { Node } from '../generated/Node'
import { advance, firstBox, newLine, pageRect, step } from './zoombox'

const page = { position: { x: 0, y: 0 }, size: { x: 600, y: 800 }, page: { lines: 'ruled', spacing: 30 } } as unknown as Node
const W = 900

describe('zoom writing window', () => {
  it('starts after the margin, on the first line', () => {
    const b = firstBox(page, W)
    const r = pageRect(page)
    expect(b.x).toBeCloseTo(r.x + 30 * 2.5 + 6)
    const h = (190 * b.w) / W
    // The first ruled line (3 spacings from the top) lies at 70 % of the window.
    expect(b.y + h * 0.7).toBeCloseTo(r.y + 90)
  })

  it('moves on when the writing reaches the right part, not before', () => {
    const b = firstBox(page, W)
    expect(advance(b, b.x + b.w * 0.5, page, W)).toBe(b)
    const next = advance(b, b.x + b.w * 0.8, page, W)
    expect(next.x).toBeCloseTo(b.x + b.w / 2)
    expect(next.y).toBe(b.y)
  })

  it('at the end of the line it starts the next one from the margin', () => {
    let b = firstBox(page, W)
    const start = b
    for (let i = 0; i < 20 && b.y === start.y; i++) b = step(b, 1, page, W)
    expect(b.y).toBeCloseTo(start.y + 30)
    expect(b.x).toBeCloseTo(start.x)
    expect(newLine(b, page, W).y).toBeCloseTo(start.y + 60)
  })

  it('going back stops at the start of the first line', () => {
    const b = firstBox(page, W)
    expect(step(b, -1, page, W).x).toBeCloseTo(b.x)
  })
})
