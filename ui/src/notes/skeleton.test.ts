import { describe, expect, it } from 'vitest'
import { folderNextTo, freeNoteName, MAX_LINES, noteSkeleton } from './skeleton'

const node = (id: string, text: string, children: string[] = [], extra: object = {}) => ({ id, text, children, note: '', task: null, ...extra })

describe('note skeleton', () => {
  const sheet = {
    nodes: {
      b: node('b', 'Budget', ['s', 'm'], { note: 'Planned: **48,000 €**' }),
      s: node('s', 'Staff', ['s1']),
      s1: node('s1', 'Two  designers\n(part time)', [], { task: { status: 'done' } }),
      m: node('m', 'Materials', [], { task: { status: 'open' } }),
    },
  } as never

  it('heading, the old note, then the branch as an outline with task boxes', () => {
    expect(noteSkeleton(sheet, 'b')).toBe('# Budget\n\nPlanned: **48,000 €**\n\n- Staff\n  - [x] Two designers (part time)\n- [ ] Materials\n')
  })

  it('without the old note when the topic keeps it; a single topic is just a heading', () => {
    expect(noteSkeleton(sheet, 'b', { includeNote: false }).startsWith('# Budget\n\n- Staff')).toBe(true)
    expect(noteSkeleton(sheet, 'm')).toBe('# Materials\n')
    expect(noteSkeleton(sheet, 'gone')).toBe('')
  })

  it('a huge branch is cut off', () => {
    const children = Array.from({ length: 300 }, (_, i) => `c${i}`)
    const big = { nodes: { r: node('r', 'Root', children), ...Object.fromEntries(children.map((c) => [c, node(c, c)])) } } as never
    expect(noteSkeleton(big, 'r').split('\n').filter((l) => l.startsWith('- ')).length).toBe(MAX_LINES)
  })
})

describe('where and how the note is named', () => {
  it('a folder next to the map file, also with Windows paths', () => {
    expect(folderNextTo('/Users/a/Plan.mindmap', 'Notes')).toBe('/Users/a/Plan – Notes')
    expect(folderNextTo('C:\\Maps\\Plan.mindmap', 'Notizen')).toBe('C:\\Maps\\Plan – Notizen')
  })

  it('a free name gets a number when the wanted one is taken', async () => {
    const taken = new Set(['Budget', 'Budget 2'])
    expect(await freeNoteName('Budget', async (n) => taken.has(n))).toBe('Budget 3')
    expect(await freeNoteName('Ideas', async (n) => taken.has(n))).toBe('Ideas')
  })
})
