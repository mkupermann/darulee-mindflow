import { describe, expect, it } from 'vitest'
import { arrangeBoxes } from './arrange'

const boxes = [
  { id: 'a', rect: { x: 0, y: 0, w: 100, h: 40 } },
  { id: 'b', rect: { x: 300, y: 30, w: 60, h: 20 } },
  { id: 'c', rect: { x: 120, y: 100, w: 40, h: 40 } },
]

describe('align and distribute', () => {
  it('aligns to the common edge and leaves boxes that are already there', () => {
    expect(arrangeBoxes(boxes, 'left')).toEqual([
      { node: 'b', position: { x: 30, y: 40 } },
      { node: 'c', position: { x: 20, y: 120 } },
    ])
    expect(arrangeBoxes(boxes, 'bottom').find((m) => m.node === 'a')!.position.y).toBe(120)
    expect(arrangeBoxes(boxes, 'center').map((m) => m.position.x)).toEqual([180, 180, 180])
  })

  it('distributes with equal gaps and keeps the outer boxes', () => {
    // Widths 100, 40, 60 in 360: gaps of 80.
    expect(arrangeBoxes(boxes, 'distribute_h')).toEqual([{ node: 'c', position: { x: 200, y: 120 } }])
    expect(arrangeBoxes(boxes.slice(0, 2), 'distribute_h')).toEqual([])
    expect(arrangeBoxes(boxes.slice(0, 1), 'left')).toEqual([])
  })
})
