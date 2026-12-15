import { describe, expect, it } from 'vitest'
import { copyBranches, outlineToClip, parseOutline, pasteBranches } from './clipboard'
import type { Node } from './generated/Node'
import type { Sheet } from './generated/Sheet'

const node = (id: string, parent: string | null, children: string[], text = id): Node => ({
  id,
  parent,
  children,
  text,
  position: { x: 0, y: 0 },
  collapsed: false,
  pinned: true,
  kind: null,
  size: null,
  note_ref: null, ink: [], page: null, note_ink: [],
  study: false,
  cards: [],
  reviews: { c: { due: '2026-01-01', interval: 3, ease: 2.5, repetitions: 1 } as never },
  task: null,
  column_status: null,
  people: [],
  owners: [],
  links: [{ id: 'l1', label: '', target: { type: 'url', url: 'https://example.org' } } as never],
  attachments: [],
  spans: [],
  note: 'n',
  table: null,
  tags: ['t'],
  properties: [],
  template: null,
  style: {},
})

const sheet = (): Sheet => ({
  id: 's',
  name: 'S',
  kind: 'mindmap',
  roots: ['r'],
  nodes: { r: node('r', null, ['a', 'b']), a: node('a', 'r', ['a1']), a1: node('a1', 'a', []), b: node('b', 'r', []) },
  edges: {
    e1: { id: 'e1', source: 'a1', target: 'a', label: '', source_anchor: null, target_anchor: null, kind: null, template: null, style: {} },
    e2: { id: 'e2', source: 'a1', target: 'b', label: '', source_anchor: null, target_anchor: null, kind: null, template: null, style: {} },
  },
  style: {},
  layout: 'mindmap',
  frames: {}, strokes: [], layers: [],
})

const counter = () => {
  let n = 0
  return () => `new${++n}`
}

describe('copying and pasting branches', () => {
  it('copies whole branches once, with the connections inside them', () => {
    const clip = copyBranches(sheet(), ['a', 'a1'])!
    expect(clip.branches.map((b) => b.map((n) => n.id))).toEqual([['a', 'a1']])
    expect(clip.edges.map((e) => e.id)).toEqual(['e1'])
    expect(clip.text).toBe('a\n\ta1')
  })

  it('pastes with new ids, keeps the structure and drops what was learned', () => {
    const s = sheet()
    const clip = copyBranches(s, ['a'])!
    const { command, roots } = pasteBranches(s, clip, 'b', 0, () => ({ x: 100, y: 50 }), counter())
    expect(command.type).toBe('insert_subtree')
    if (command.type !== 'insert_subtree') return
    const [root, child] = command.nodes
    expect(roots).toEqual([root.id])
    expect(root.parent).toBe('b')
    expect(root.children).toEqual([child.id])
    expect(child.parent).toBe(root.id)
    expect(new Set([root.id, child.id, 'a', 'a1']).size).toBe(4)
    expect(root.position).toEqual({ x: 100, y: 50 })
    expect(root.pinned).toBe(false)
    expect(root.reviews).toEqual({})
    expect(root.note).toBe('n')
    expect(root.links[0].id).not.toBe('l1')
    expect(command.edges).toHaveLength(1)
    expect(command.edges[0].source).toBe(child.id)
    expect(command.edges[0].target).toBe(root.id)
  })

  it('returns nothing when no topic is selected', () => {
    expect(copyBranches(sheet(), [])).toBeNull()
  })
})

describe('pasted text becomes topics', () => {
  it('nests by indentation and strips list markers', () => {
    expect(parseOutline('Ziele\n  - Umsatz\n    - Europa\n  - Kosten\nRisiken')).toEqual([
      { text: 'Ziele', depth: 0 },
      { text: 'Umsatz', depth: 1 },
      { text: 'Europa', depth: 2 },
      { text: 'Kosten', depth: 1 },
      { text: 'Risiken', depth: 0 },
    ])
  })

  it('puts list items below their Markdown heading', () => {
    expect(parseOutline('# Plan\n## Phase 1\n- Start\n1. Ende\n## Phase 2')).toEqual([
      { text: 'Plan', depth: 0 },
      { text: 'Phase 1', depth: 1 },
      { text: 'Start', depth: 2 },
      { text: 'Ende', depth: 2 },
      { text: 'Phase 2', depth: 1 },
    ])
  })

  it('never skips a level and ignores empty lines', () => {
    expect(parseOutline('\n\t\t\tTief\n\nFlach\n')).toEqual([
      { text: 'Tief', depth: 0 },
      { text: 'Flach', depth: 0 },
    ])
  })

  it('builds one branch per top-level line', () => {
    const clip = outlineToClip(parseOutline('A\n\tA1\nB'), counter())!
    expect(clip.branches.map((b) => b.map((n) => n.text))).toEqual([['A', 'A1'], ['B']])
    expect(clip.branches[0][0].children).toEqual([clip.branches[0][1].id])
    expect(clip.branches[0][1].parent).toBe(clip.branches[0][0].id)
  })

  it('has nothing to offer for blank text', () => {
    expect(outlineToClip(parseOutline('  \n'), counter())).toBeNull()
  })
})
