import { describe, expect, it } from 'vitest'
import { compareSheets, countMarks, timePoints } from './compare'

const n = (id: string, extra: object = {}) => ({ id, text: id, note: '', kind: null, task: null, parent: null, position: { x: 0, y: 0 }, ...extra })

describe('comparing two states of a sheet', () => {
  it('finds new, changed, moved and removed topics', () => {
    const before = { nodes: { a: n('a'), b: n('b'), c: n('c'), gone: n('gone') } } as never
    const now = { nodes: { a: n('a'), b: n('b', { text: 'B!' }), c: n('c', { position: { x: 40, y: 0 } }), fresh: n('fresh') } } as never
    const d = compareSheets(before, now)
    expect([...d.marks]).toEqual([
      ['b', 'changed'],
      ['c', 'moved'],
      ['fresh', 'added'],
    ])
    expect(d.removed).toEqual(['gone'])
    expect(countMarks(d)).toEqual({ added: 1, changed: 1, moved: 1, removed: 1 })
  })

  it('a tiny shift is not a move; a sheet that did not exist makes everything new', () => {
    const now = { nodes: { a: n('a', { position: { x: 1, y: 1 } }) } } as never
    expect(compareSheets({ nodes: { a: n('a') } } as never, now).marks.size).toBe(0)
    expect([...compareSheets(null, now).marks]).toEqual([['a', 'added']])
  })

  it('points: saved states, then the steps of this session, then now', () => {
    const p = timePoints({ versions: [{ index: 0, saved_at: '2026-12-01T09:00:00Z' }], steps: [{ back: 2, at_ms: 1 }, { back: 1, at_ms: 2 }] })
    expect(p.map((x) => x.kind)).toEqual(['version', 'step', 'step', 'now'])
  })
})
