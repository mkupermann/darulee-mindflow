import { describe, expect, it } from 'vitest'
import type { Node } from '../generated/Node'
import type { Sheet } from '../generated/Sheet'
import type { TaskStatus } from '../generated/TaskStatus'
import { blankTask, makeTasks, setStatus, statusCommands, subtaskFor, subtasks, taskAbove, withStatus } from './tasks'

const TODAY = '2026-12-02'

const node = (id: string, parent: string | null, children: string[], status?: TaskStatus): Node =>
  ({ id, parent, children, text: id, task: status ? { ...blankTask(), status } : null }) as unknown as Node

/** plan → (a, b, c) all tasks; a → (a1, a2) tasks; note is a plain topic with a task below. */
const sheet = (statuses: Partial<Record<string, TaskStatus>> = {}): Sheet =>
  ({
    id: 's',
    roots: ['plan'],
    nodes: {
      plan: node('plan', null, ['a', 'b', 'c', 'note'], statuses.plan ?? 'open'),
      a: node('a', 'plan', ['a1', 'a2'], statuses.a ?? 'open'),
      a1: node('a1', 'a', [], statuses.a1 ?? 'open'),
      a2: node('a2', 'a', [], statuses.a2 ?? 'open'),
      b: node('b', 'plan', [], statuses.b ?? 'open'),
      c: node('c', 'plan', [], statuses.c ?? 'open'),
      note: node('note', 'plan', ['n1']),
      n1: node('n1', 'note', [], statuses.n1 ?? 'open'),
    },
  }) as unknown as Sheet

const changed = (s: Sheet, id: string, status: TaskStatus) =>
  Object.fromEntries(statusCommands(s, id, status, TODAY).map((c) => (c.type === 'set_task' ? [c.node, c.task?.status] : ['?', '?'])))

describe('completing a task', () => {
  it('fills the progress and notes the day', () => {
    expect(withStatus({ ...blankTask(), progress: 40 }, 'done', TODAY)).toMatchObject({ status: 'done', progress: 100, completed: TODAY })
  })

  it('opening it again clears the day and the full progress, but keeps a partial one', () => {
    const done = withStatus(blankTask(), 'done', TODAY)
    expect(withStatus(done, 'open', TODAY)).toMatchObject({ status: 'open', progress: null, completed: null })
    expect(withStatus({ ...blankTask(), status: 'blocked', progress: 40 }, 'in_progress', TODAY)).toMatchObject({ progress: 40, completed: null })
  })

  it('keeps the first completion day when nothing changes', () => {
    const done = { ...blankTask(), status: 'done' as const, progress: 100, completed: '2026-11-01' }
    expect(withStatus(done, 'done', TODAY)).toBe(done)
  })
})

describe('tasks above follow their subtasks', () => {
  it('leaves the task above alone while a subtask is still open', () => {
    expect(changed(sheet(), 'a1', 'done')).toEqual({ a1: 'done' })
  })

  it('completes the task above with its last subtask, and hands that up', () => {
    expect(changed(sheet({ a1: 'done' }), 'a2', 'done')).toEqual({ a2: 'done', a: 'done' })
    expect(changed(sheet({ a1: 'done', b: 'done', c: 'cancelled' }), 'a2', 'done')).toEqual({ a2: 'done', a: 'done', plan: 'done' })
  })

  it('does not complete a task whose subtasks were all cancelled', () => {
    expect(changed(sheet({ a1: 'cancelled' }), 'a2', 'cancelled')).toEqual({ a2: 'cancelled' })
  })

  it('takes a done task back to "in progress" when a subtask is opened again', () => {
    const all = sheet({ plan: 'done', a: 'done', a1: 'done', a2: 'done', b: 'done', c: 'done' })
    expect(changed(all, 'a1', 'open')).toEqual({ a1: 'open', a: 'in_progress', plan: 'in_progress' })
  })

  it('stops at a plain topic in between', () => {
    expect(changed(sheet({ a: 'done', b: 'done', c: 'done' }), 'n1', 'done')).toEqual({ n1: 'done' })
  })

  it('gives one command, or none when nothing changes', () => {
    expect(setStatus(sheet(), 'a1', 'open', TODAY)).toBeNull()
    expect(setStatus(sheet(), 'a1', 'done', TODAY)?.type).toBe('set_task')
    expect(setStatus(sheet({ a1: 'done' }), 'a2', 'done', TODAY)?.type).toBe('batch')
  })
})

describe('what a subtask is', () => {
  it('is a task directly under a task; a plain topic in between ends it', () => {
    expect(taskAbove(sheet(), 'a1')).toBe('s/a')
    expect(taskAbove(sheet(), 'a')).toBe('s/plan')
    expect(taskAbove(sheet(), 'n1')).toBeNull()
    expect(taskAbove(sheet(), 'plan')).toBeNull()
  })
})

describe('counting subtasks', () => {
  it('counts direct subtasks that are not cancelled', () => {
    expect(subtasks(sheet({ a1: 'done', a2: 'cancelled' }), 'a')).toEqual({ done: 1, total: 1 })
    expect(subtasks(sheet({ a: 'done' }), 'plan')).toEqual({ done: 1, total: 3 })
    expect(subtasks(sheet(), 'b')).toBeNull()
  })
})

describe('marking a branch as a task', () => {
  /** root → br → (x → (x1, x2), y); z elsewhere; only y is a task already. */
  const tree = (): Sheet =>
    ({
      id: 's',
      roots: ['root'],
      nodes: {
        root: node('root', null, ['br', 'z']),
        br: node('br', 'root', ['x', 'y']),
        x: node('x', 'br', ['x1', 'x2']),
        x1: node('x1', 'x', []),
        x2: node('x2', 'x', []),
        y: { ...node('y', 'br', [], 'in_progress') },
        z: node('z', 'root', []),
      },
    }) as unknown as Sheet
  const marked = (cs: ReturnType<typeof makeTasks>) => cs.map((c) => (c.type === 'set_task' ? c.node : '?')).sort()

  it('makes the branch and every topic below it a task', () => {
    expect(marked(makeTasks(tree(), ['br']))).toEqual(['br', 'x', 'x1', 'x2'])
  })
  it('leaves tasks that exist as they are, and nothing outside the branch', () => {
    const cs = makeTasks(tree(), ['br'])
    expect(marked(cs)).not.toContain('y')
    expect(marked(cs)).not.toContain('z')
    expect(marked(cs)).not.toContain('root')
  })
  it('several branches at once, each topic once', () => {
    expect(marked(makeTasks(tree(), ['x', 'br', 'z']))).toEqual(['br', 'x', 'x1', 'x2', 'z'])
  })
  it('subtasks take project and subject of the task above', () => {
    const s = tree()
    ;(s.nodes.br as Node).task = { ...blankTask(), project: 'Umzug', subject: 'IT' }
    const cs = makeTasks(s, ['br'])
    const x1 = cs.find((c) => c.type === 'set_task' && c.node === 'x1')
    expect(x1?.type === 'set_task' && x1.task).toMatchObject({ status: 'open', project: 'Umzug', subject: 'IT' })
    expect(marked(cs)).not.toContain('br')
  })
  it('a new topic under a task is a subtask; under a plain topic it is not', () => {
    const s = tree()
    expect(subtaskFor(s, 'y')).toMatchObject({ status: 'open' })
    expect(subtaskFor(s, 'x')).toBeNull()
    expect(subtaskFor(s, null)).toBeNull()
  })
})
