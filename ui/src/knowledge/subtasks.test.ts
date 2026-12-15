import { describe, expect, it } from 'vitest'
import { nest, progressOf, shownRows, toggled } from './subtasks'

interface Row {
  key: string
  parent: string | null
  status?: string
}
const row = (key: string, parent: string | null = null, status = 'open'): Row => ({ key, parent, status })
const keys = (rows: { row: Row; depth: number }[]) => rows.map((r) => `${'  '.repeat(r.depth)}${r.row.key}`)

describe('tasks with their subtasks', () => {
  // Sorted as a list would be: by status and date, not by where they belong.
  const rows = [row('b1', 'b'), row('a'), row('a1x', 'a1'), row('b'), row('a2', 'a', 'done'), row('a1', 'a'), row('lost', 'gone')]

  it('stand under their task, however the list is sorted', () => {
    const tree = nest(rows)
    expect(keys(tree)).toEqual(['a', '  a2', '  a1', '    a1x', 'b', '  b1', 'lost'])
    expect(tree.map((r) => r.kids)).toEqual([2, 0, 1, 0, 1, 0, 0])
    // A subtask whose task is not in the list (filtered away) stands on its own.
    expect(tree.find((r) => r.row.key === 'lost')?.depth).toBe(0)
  })

  it('fold away with everything below them', () => {
    const tree = nest(rows)
    expect(keys(shownRows(tree, new Set(['a'])))).toEqual(['a', 'b', '  b1', 'lost'])
    expect(keys(shownRows(tree, new Set(['a1', 'b'])))).toEqual(['a', '  a2', '  a1', 'b', 'lost'])
    expect(keys(shownRows(tree, new Set()))).toEqual(keys(tree))
  })

  it('count as done or not; cancelled ones do not count', () => {
    const all = [row('a'), row('a1', 'a', 'done'), row('a2', 'a', 'open'), row('a3', 'a', 'cancelled'), row('a1x', 'a1', 'done')]
    expect(progressOf(all, 'a', (r) => r.status!)).toEqual({ done: 1, total: 2 })
    expect(progressOf(all, 'a1', (r) => r.status!)).toEqual({ done: 1, total: 1 })
    expect(progressOf(all, 'a2', (r) => r.status!)).toBeNull()
  })

  it('a set of keys is toggled without changing the old one', () => {
    const one = new Set(['a'])
    expect([...toggled(one, 'b')]).toEqual(['a', 'b'])
    expect([...toggled(one, 'a')]).toEqual([])
    expect([...one]).toEqual(['a'])
  })
})
