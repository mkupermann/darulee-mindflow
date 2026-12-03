import { describe, expect, it } from 'vitest'
import { touchedNodes } from './touched'

describe('touchedNodes', () => {
  it('finds created and moved topics, also inside batches', () => {
    expect(
      touchedNodes({
        type: 'batch',
        commands: [
          { type: 'add_node', sheet: 's', node: 'a', parent: null, index: 0, text: '', position: { x: 0, y: 0 } },
          { type: 'set_pinned', sheet: 's', node: 'x', pinned: true },
          { type: 'move_nodes', sheet: 's', moves: [{ node: 'b', position: { x: 1, y: 2 } }] },
          { type: 'batch', commands: [{ type: 'reparent_node', sheet: 's', node: 'c', parent: null, index: 0 }] },
        ],
      }),
    ).toEqual(['a', 'b', 'c'])
    expect(touchedNodes({ type: 'set_node_text', sheet: 's', node: 'a', text: 'x' })).toEqual([])
    expect(touchedNodes(null)).toEqual([])
  })
})
