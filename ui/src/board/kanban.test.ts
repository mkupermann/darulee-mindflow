import { describe, expect, it } from 'vitest'
import type { Command } from '../generated/Command'
import type { Document } from '../generated/Document'
import type { Node } from '../generated/Node'
import type { Task } from '../generated/Task'
import type { TaskStatus } from '../generated/TaskStatus'
import { withBoardRule } from './kanban'

const TODAY = '2026-12-15'

const task = (status: TaskStatus, extra: Partial<Task> = {}): Task => ({ status, priority: null, progress: null, start: null, due: null, completed: null, assignees: [], project: '', subject: '', ...extra })

const node = (id: string, parent: string | null, children: string[], extra: Partial<Node> = {}): Node => ({
  id, parent, children, text: id, position: { x: 0, y: 0 }, collapsed: false, pinned: false, kind: null, size: null, note_ref: null, ink: [], page: null, note_ink: [], study: false, cards: [], reviews: {}, task: null, column_status: null, people: [], owners: [],
  links: [], attachments: [], spans: [], note: '', table: null, tags: [], properties: [], template: null, style: {}, ...extra,
})

// board -> [todo -> [a -> [a1], b], doing -> [c], done -> [], misc -> [m]]; loose is a second root
const doc: Document = {
  title: '', theme: 'classic', templates: {}, default_templates: {}, people: {},
  sheets: [
    {
      id: 's', name: 'S', kind: 'mindmap', style: {}, layout: 'tree_down', edges: {}, frames: {}, strokes: [], layers: [],
      roots: ['board', 'loose'],
      nodes: {
        board: node('board', null, ['todo', 'doing', 'done', 'misc']),
        todo: node('todo', 'board', ['a', 'b'], { column_status: 'open' }),
        doing: node('doing', 'board', ['c'], { column_status: 'in_progress' }),
        done: node('done', 'board', [], { column_status: 'done' }),
        misc: node('misc', 'board', ['m']),
        a: node('a', 'todo', ['a1'], { task: task('open', { priority: 2 }) }),
        a1: node('a1', 'a', [], { task: task('open') }),
        b: node('b', 'todo', []),
        c: node('c', 'doing', [], { task: task('in_progress', { progress: 40 }) }),
        m: node('m', 'misc', [], { task: task('open') }),
        loose: node('loose', null, []),
      },
    },
  ],
}

const extras = (command: Command): Command[] => {
  const out = withBoardRule(doc, command, TODAY)
  if (out === command) return []
  expect(out.type).toBe('batch')
  if (out.type !== 'batch') return []
  // What was asked for comes first and unchanged.
  const asked = command.type === 'batch' ? command.commands : [command]
  expect(out.commands.slice(0, asked.length)).toEqual(asked)
  return out.commands.slice(asked.length)
}

describe('a column sets the status of what is placed in it', () => {
  it('gives a moved card the status of its new column', () => {
    expect(extras({ type: 'reparent_node', sheet: 's', node: 'a', parent: 'doing', index: 1 })).toEqual([
      { type: 'set_task', sheet: 's', node: 'a', task: task('in_progress', { priority: 2 }) },
    ])
  })

  it('completes a card dropped on the done column and notes the day', () => {
    expect(extras({ type: 'reparent_node', sheet: 's', node: 'c', parent: 'done', index: 0 })).toEqual([
      { type: 'set_task', sheet: 's', node: 'c', task: task('done', { progress: 100, completed: TODAY }) },
    ])
  })

  it('turns a plain topic into a task', () => {
    expect(extras({ type: 'reparent_node', sheet: 's', node: 'loose', parent: 'doing', index: 0 })).toEqual([
      { type: 'set_task', sheet: 's', node: 'loose', task: task('in_progress') },
    ])
  })

  it('gives a new card the status of its column', () => {
    expect(extras({ type: 'add_node', sheet: 's', node: 'n', parent: 'doing', index: 1, text: '', position: { x: 0, y: 0 } })).toEqual([
      { type: 'set_task', sheet: 's', node: 'n', task: task('in_progress') },
    ])
  })

  it('makes a new card look like the cards already in the column', () => {
    const styled: Document = { ...doc, sheets: [{ ...doc.sheets[0], nodes: { ...doc.sheets[0].nodes, c: { ...doc.sheets[0].nodes.c, style: { shape: 'rounded_rectangle', min_width: 198 } } } }] }
    const add: Command = { type: 'add_node', sheet: 's', node: 'n', parent: 'doing', index: 1, text: '', position: { x: 0, y: 0 } }
    const out = withBoardRule(styled, add, TODAY)
    expect(out).toEqual({
      type: 'batch',
      commands: [
        add,
        { type: 'set_task', sheet: 's', node: 'n', task: task('in_progress') },
        { type: 'set_style', target: { type: 'node', sheet: 's', node: 'n' }, style: { shape: 'rounded_rectangle', min_width: 198 } },
      ],
    })
    // In an empty column the cards of the other columns are the model.
    const first = withBoardRule(styled, { ...add, parent: 'done', index: 0 }, TODAY)
    expect(first.type === 'batch' && first.commands[2]).toEqual({ type: 'set_style', target: { type: 'node', sheet: 's', node: 'n' }, style: { shape: 'rounded_rectangle', min_width: 198 } })
    // A card that is moved keeps its own look.
    expect(extras({ type: 'reparent_node', sheet: 's', node: 'a', parent: 'doing', index: 1 })).toHaveLength(1)
  })

  it('gives a pasted branch the status of the column it lands in', () => {
    const pasted = node('p', 'doing', ['p1'], { task: task('open', { priority: 1 }) })
    expect(extras({ type: 'insert_subtree', sheet: 's', index: 1, nodes: [pasted, node('p1', 'p', [])], edges: [] })).toEqual([
      { type: 'set_task', sheet: 's', node: 'p', task: task('in_progress', { priority: 1 }) },
    ])
  })

  it('leaves everything else alone', () => {
    const unchanged: Command[] = [
      // reordering within the column
      { type: 'reparent_node', sheet: 's', node: 'a', parent: 'todo', index: 1 },
      // below a card, out of the board, and into a topic that is no column
      { type: 'reparent_node', sheet: 's', node: 'c', parent: 'a', index: 0 },
      { type: 'reparent_node', sheet: 's', node: 'a', parent: null, index: 0 },
      { type: 'reparent_node', sheet: 's', node: 'a', parent: 'misc', index: 0 },
      { type: 'add_node', sheet: 's', node: 'n', parent: 'a', index: 0, text: '', position: { x: 0, y: 0 } },
      { type: 'add_node', sheet: 's', node: 'n', parent: null, index: 0, text: '', position: { x: 0, y: 0 } },
      { type: 'set_node_text', sheet: 's', node: 'a', text: 'x' },
      { type: 'reparent_node', sheet: 'gone', node: 'a', parent: 'doing', index: 0 },
    ]
    for (const command of unchanged) expect(withBoardRule(doc, command, TODAY)).toBe(command)
  })

  it('handles every card of a drag in one batch', () => {
    const drag: Command = {
      type: 'batch',
      commands: [
        { type: 'reparent_node', sheet: 's', node: 'a', parent: 'doing', index: 1 },
        { type: 'reparent_node', sheet: 's', node: 'b', parent: 'doing', index: 2 },
        { type: 'move_nodes', sheet: 's', moves: [] },
      ],
    }
    expect(extras(drag)).toEqual([
      { type: 'set_task', sheet: 's', node: 'a', task: task('in_progress', { priority: 2 }) },
      { type: 'set_task', sheet: 's', node: 'b', task: task('in_progress') },
    ])
  })
})

describe('a card follows its status', () => {
  it('moves to the end of the column for the new status', () => {
    expect(extras({ type: 'set_task', sheet: 's', node: 'a', task: task('in_progress', { priority: 2 }) })).toEqual([
      { type: 'reparent_node', sheet: 's', node: 'a', parent: 'doing', index: 1 },
    ])
  })

  it('stays where it is without a column for the status, off the board, or as a subtask', () => {
    const unchanged: Command[] = [
      { type: 'set_task', sheet: 's', node: 'a', task: task('cancelled') },
      { type: 'set_task', sheet: 's', node: 'a', task: task('open', { priority: 5 }) },
      { type: 'set_task', sheet: 's', node: 'a', task: null },
      { type: 'set_task', sheet: 's', node: 'm', task: task('done') },
      { type: 'set_task', sheet: 's', node: 'a1', task: task('done') },
    ]
    for (const command of unchanged) expect(withBoardRule(doc, command, TODAY)).toBe(command)
  })

  it('counts cards that arrive in the same batch', () => {
    const both: Command = {
      type: 'batch',
      commands: [
        { type: 'set_task', sheet: 's', node: 'a', task: task('done') },
        { type: 'set_task', sheet: 's', node: 'c', task: task('done') },
      ],
    }
    expect(extras(both)).toEqual([
      { type: 'reparent_node', sheet: 's', node: 'a', parent: 'done', index: 0 },
      { type: 'reparent_node', sheet: 's', node: 'c', parent: 'done', index: 1 },
    ])
  })

  it('does not answer its own move: a drag that already sets the status is left as it is', () => {
    const command: Command = {
      type: 'batch',
      commands: [
        { type: 'reparent_node', sheet: 's', node: 'a', parent: 'doing', index: 1 },
        { type: 'set_task', sheet: 's', node: 'a', task: task('in_progress', { priority: 2 }) },
      ],
    }
    expect(withBoardRule(doc, command, TODAY)).toBe(command)
  })
})

describe('marking a topic as a column', () => {
  it('gives its cards the status', () => {
    expect(extras({ type: 'set_column_status', sheet: 's', node: 'misc', status: 'blocked' })).toEqual([
      { type: 'set_task', sheet: 's', node: 'm', task: task('blocked') },
    ])
    expect(withBoardRule(doc, { type: 'set_column_status', sheet: 's', node: 'todo', status: null }, TODAY)).toEqual({ type: 'set_column_status', sheet: 's', node: 'todo', status: null })
  })
})
