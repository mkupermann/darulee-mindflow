import { describe, expect, it } from 'vitest'
import { anchoredEdge, anchorPoint, dropTargetAt, facingSides, nearestAnchor, snapBox } from './geometry'

const a = { x: 0, y: 0, w: 100, h: 40 }
const b = { x: 300, y: 0, w: 100, h: 40 }
const below = { x: 0, y: 200, w: 100, h: 40 }

describe('anchors', () => {
  it('sit at 12, 3, 6, 9 o\'clock and the centre', () => {
    expect(anchorPoint(a, 'top')).toEqual({ x: 50, y: 0 })
    expect(anchorPoint(a, 'right')).toEqual({ x: 100, y: 20 })
    expect(anchorPoint(a, 'bottom')).toEqual({ x: 50, y: 40 })
    expect(anchorPoint(a, 'left')).toEqual({ x: 0, y: 20 })
    expect(anchorPoint(a, 'center')).toEqual({ x: 50, y: 20 })
  })
  it('pick facing sides automatically', () => {
    expect(facingSides(a, b)).toEqual(['right', 'left'])
    expect(facingSides(b, a)).toEqual(['left', 'right'])
    expect(facingSides(a, below)).toEqual(['bottom', 'top'])
  })
  it('start and end exactly at chosen anchors', () => {
    const edge = anchoredEdge(a, b, 'curved', 'top', 'bottom')
    expect(edge.s).toEqual({ x: 50, y: 0 })
    expect(edge.e).toEqual({ x: 350, y: 40 })
    expect(edge.d.startsWith('M50,0 C')).toBe(true)
    const auto = anchoredEdge(a, b, 'straight', null, null)
    expect([auto.s, auto.e]).toEqual([{ x: 100, y: 20 }, { x: 300, y: 20 }])
  })
  it('centre anchors end at the border, not inside', () => {
    const edge = anchoredEdge(a, b, 'straight', 'center', 'center')
    expect(edge.s.x).toBeCloseTo(100)
    expect(edge.e.x).toBeCloseTo(298)
  })
  it('finds the anchor under the pointer', () => {
    expect(nearestAnchor(a, { x: 52, y: 3 }, 10)).toBe('top')
    expect(nearestAnchor(a, { x: 50, y: 20 }, 10)).toBe('center')
    expect(nearestAnchor(a, { x: 30, y: 30 }, 5)).toBeNull()
  })
})

describe('snapping', () => {
  it('aligns centres and edges within the threshold and reports guides', () => {
    const moved = { x: 303, y: 197, w: 100, h: 40 }
    const { dx, dy, guides } = snapBox(moved, [b, below], 6)
    expect(dx).toBe(-3)
    expect(dy).toBe(3)
    expect(guides.map((g) => g.axis).sort()).toEqual(['x', 'y'])
  })
  it('leaves far boxes alone', () => {
    expect(snapBox({ x: 500, y: 500, w: 10, h: 10 }, [a], 6)).toEqual({ dx: 0, dy: 0, guides: [] })
  })
})

describe('where a dragged topic is dropped', () => {
  const a = { id: 'a', x: 0, y: 0, w: 100, h: 30 }
  const b = { id: 'b', x: 0, y: 100, w: 100, h: 30 }
  const top = { id: 'top', x: 50, y: 0, w: 100, h: 30 }

  it('takes the topic under the pointer, the one drawn last when two overlap', () => {
    expect(dropTargetAt([a, b], { x: 10, y: 110 }, null, 0)).toBe('b')
    expect(dropTargetAt([a, top], { x: 60, y: 10 }, null, 0)).toBe('top')
  })

  it('needs a direct hit when near misses do not count', () => {
    expect(dropTargetAt([a, b], { x: 50, y: 45 }, null, 0)).toBeNull()
  })

  it('accepts a near miss and prefers the closer topic', () => {
    expect(dropTargetAt([a, b], { x: 50, y: 45 }, null, 26)).toBe('a')
    expect(dropTargetAt([a, b], { x: 50, y: 80 }, null, 26)).toBe('b')
    expect(dropTargetAt([a, b], { x: 50, y: 65 }, null, 10)).toBeNull()
  })

  it('accepts a topic clearly covered by the dragged box although the pointer is elsewhere', () => {
    const dragged = { x: 40, y: 95, w: 120, h: 30 }
    expect(dropTargetAt([a, b], { x: 175, y: 110 }, dragged, 26)).toBe('b')
    expect(dropTargetAt([a, b], { x: 400, y: 400 }, { x: 340, y: 385, w: 120, h: 30 }, 26)).toBeNull()
  })
})
