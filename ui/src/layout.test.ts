import { describe, expect, it } from 'vitest'
import { routePath, segments } from './canvas/geometry'
import type { Sheet } from './generated/Sheet'
import { reorder, reparentOnly } from './ops'

const node = (id: string, parent: string | null, children: string[], x: number, y: number) => ({
  id, parent, children, text: id, position: { x, y }, collapsed: false, task: null, people: [], links: [], attachments: [],
  spans: [], note: '', tags: [], template: null, style: {},
})

/** root with children a (y=-50), b (y=0), c (y=50) to the right, d (y=0) to the left */
const sheet: Sheet = {
  id: 's', name: 'S', kind: 'mindmap', roots: ['root'], style: {}, layout: 'mindmap', edges: {}, frames: {},
  nodes: {
    root: node('root', null, ['a', 'b', 'c', 'd'], 0, 0),
    a: node('a', 'root', [], 200, -50),
    b: node('b', 'root', [], 200, 0),
    c: node('c', 'root', [], 200, 50),
    d: node('d', 'root', [], -200, 0),
  },
}

describe('re-ordering by drag in automatic layouts', () => {
  it('moves a topic below its siblings on the same side', () => {
    expect(reorder(sheet, 'mindmap', 'a', { x: 200, y: 70 })).toEqual({ type: 'reparent_node', sheet: 's', node: 'a', parent: 'root', index: 2 })
  })
  it('moves a topic to the left side group', () => {
    expect(reorder(sheet, 'mindmap', 'a', { x: -200, y: 40 })).toEqual({ type: 'reparent_node', sheet: 's', node: 'a', parent: 'root', index: 3 })
  })
  it('keeps the order when dropped in place', () => {
    expect(reorder(sheet, 'mindmap', 'b', { x: 210, y: 5 })).toBeNull()
  })
  it('orders by x in top-down trees', () => {
    expect(reorder(sheet, 'tree_down', 'a', { x: 500, y: 0 })).toMatchObject({ index: 3 })
    expect(reorder(sheet, 'tree_down', 'c', { x: -500, y: 0 })).toMatchObject({ index: 0 })
  })
  it('does not reorder roots', () => {
    expect(reorder(sheet, 'mindmap', 'root', { x: 9, y: 9 })).toBeNull()
  })
  it('re-parents without positions', () => {
    expect(reparentOnly(sheet, ['d'], 'a')).toEqual({ type: 'batch', commands: [{ type: 'reparent_node', sheet: 's', node: 'd', parent: 'a', index: 0 }] })
    expect(reparentOnly(sheet, ['a'], 'root')).toBeNull()
  })
})

describe('line jumps', () => {
  const horizontal = [{ x: 0, y: 0 }, { x: 100, y: 0 }]
  const vertical: [{ x: number; y: number }, { x: number; y: number }] = [{ x: 50, y: -20 }, { x: 50, y: 20 }]
  it('bridge vertical lines drawn earlier', () => {
    const d = routePath(horizontal, [vertical], 5)
    expect(d).toContain('A5,5')
    expect(d).toContain('L45,0')
  })
  it('leave lines alone without crossings or when disabled', () => {
    expect(routePath(horizontal, [], 5)).not.toContain('A')
    expect(routePath(horizontal, [vertical], null)).not.toContain('A')
    expect(routePath(horizontal, [[{ x: 50, y: 5 }, { x: 50, y: 30 }]], 5)).not.toContain('A')
  })
  it('splits polylines into segments', () => {
    expect(segments([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }])).toHaveLength(2)
  })
})
