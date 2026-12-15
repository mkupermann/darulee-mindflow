import { describe, expect, it } from 'vitest'
import type { Document } from '../generated/Document'
import type { Node } from '../generated/Node'
import type { NoteTask } from '../generated/NoteTask'
import type { NoteTaskFields } from '../generated/NoteTaskFields'
import type { Task } from '../generated/Task'
import { collectTasks, noteItems } from './calendar'
import { groupTasks, inboxPlace, pathText, placeLabel, placeOptions, taskAt, type Words } from './places'

const task = (extra: Partial<Task> = {}): Task => ({ status: 'open', priority: null, progress: null, start: null, due: null, completed: null, assignees: [], project: '', subject: '', ...extra })
const node = (id: string, extra: Partial<Node> = {}): Node =>
  ({ id, parent: null, children: [], text: id, position: { x: 0, y: 0 }, task: null, tags: [], column_status: null, ...extra }) as unknown as Node
const sheet = (id: string, name: string, kind: string, nodes: Node[]) => ({ id, name, kind, roots: nodes.filter((n) => !n.parent).map((n) => n.id), nodes: Object.fromEntries(nodes.map((n) => [n.id, n])) })
const board = {
  people: { p1: { id: 'p1', name: 'Anna Schmidt' } },
  sheets: [
    sheet('d', 'Prozess', 'bpmn', [node('start')]),
    sheet('k', 'Kanban-Board', 'mindmap', [
      node('root', { text: 'Kanban-Board', children: ['todo', 'doing'] }),
      node('todo', { text: 'Backlog', parent: 'root', children: ['a'], column_status: 'open' } as Partial<Node>),
      node('doing', { text: 'In Arbeit', parent: 'root', children: ['b'], column_status: 'in_progress' } as Partial<Node>),
      node('a', { text: 'Angebote einholen', parent: 'todo', task: task({ project: 'Haus' }) }),
      node('b', { text: 'Entwurf schreiben', parent: 'doing', children: ['b1'], task: task({ status: 'in_progress', assignees: ['p1'] }) }),
      node('b1', { text: 'Gliederung', parent: 'b', task: task() }),
    ]),
    sheet('m', 'Ideen', 'mindmap', [node('idee', { text: 'Ideen' })]),
  ],
} as unknown as Document
const fields = (text: string, extra: Partial<NoteTaskFields> = {}): NoteTaskFields => ({ text, status: 'open', priority: null, start: null, due: null, completed: null, people: [], tags: [], project: '', subject: '', ...extra })
const notes: NoteTask[] = [
  { note: 'Projekte/Plan', line: 2, raw: '- [ ] Umzug', fields: fields('Umzug', { project: 'Haus' }), parent: null },
  { note: 'Projekte/Plan', line: 3, raw: '  - [x] Kartons', fields: fields('Kartons', { status: 'done', people: ['Ben'] }), parent: 2 },
]
const words: Words = { note: 'Notiz', subtaskOf: 'Unteraufgabe von', noProject: 'Ohne Projekt', noPerson: 'Ohne Person', status: (s) => `S:${s}` }
const all = [...collectTasks(board), ...noteItems(notes, Object.values(board.people))]
const by = (title: string) => all.find((x) => x.title === title)!

describe('where a task lies', () => {
  it('is the sheet and the topics above it, or the note and the tasks above it', () => {
    expect(by('Angebote einholen').path).toEqual(['Kanban-Board', 'Backlog'])
    expect(by('Gliederung').path).toEqual(['Kanban-Board', 'In Arbeit', 'Entwurf schreiben'])
    expect(by('Umzug').path).toEqual(['Projekte/Plan'])
    expect(by('Kartons').path).toEqual(['Projekte/Plan', 'Umzug'])
  })

  it('reads as one line that says whether it is a note, and keeps both ends of a long way', () => {
    expect(pathText(by('Gliederung'), words)).toBe('Kanban-Board › In Arbeit › Entwurf schreiben')
    expect(pathText(by('Kartons'), words)).toBe('Notiz Plan › Umzug')
    expect(pathText({ ...by('Gliederung'), path: ['A', 'B', 'C', 'D', 'E'] }, words)).toBe('A › … › D › E')
  })
})

describe('where a new task goes', () => {
  it('is the inbox: the column for open tasks, else the inbox note, else the main topic', () => {
    expect(inboxPlace(board, 'm', ['Plan'], 'Eingang')).toEqual({ kind: 'node', sheet: 'k', node: 'todo' })
    const plain = { ...board, sheets: [board.sheets[0], board.sheets[2]] } as unknown as Document
    expect(inboxPlace(plain, 'm', ['Plan'], 'Eingang')).toEqual({ kind: 'note', note: 'Eingang' })
    expect(inboxPlace(plain, 'd', null, 'Eingang')).toEqual({ kind: 'node', sheet: 'm', node: 'idee' })
    expect(inboxPlace({ ...board, sheets: [board.sheets[0]] } as unknown as Document, 'd', null, 'Eingang')).toBeNull()
  })

  it('has a name to read', () => {
    expect(placeLabel(board, all, { kind: 'node', sheet: 'k', node: 'todo' }, words)).toBe('Kanban-Board › Backlog')
    expect(placeLabel(board, all, { kind: 'node', sheet: 'm', node: 'idee' }, words)).toBe('Ideen')
    expect(placeLabel(board, all, { kind: 'note', note: 'Projekte/Plan' }, words)).toBe('Notiz Plan')
    expect(placeLabel(board, all, { kind: 'task', key: 'k/b' }, words)).toBe('Unteraufgabe von Entwurf schreiben')
  })

  it('can be chosen: columns and main topics of the maps, the notes, and tasks once one is looked for', () => {
    const offered = placeOptions(board, all, ['Projekte/Plan', 'Eingang'], '', words)
    expect(offered.map((o) => [o.group, o.label])).toEqual([
      ['sheet', 'Kanban-Board › Backlog'],
      ['sheet', 'Kanban-Board › In Arbeit'],
      ['sheet', 'Ideen'],
      ['note', 'Notiz Plan'],
      ['note', 'Notiz Eingang'],
    ])
    expect(placeOptions(board, all, null, '', words).some((o) => o.group === 'note')).toBe(false)
    expect(placeOptions(board, all, ['Projekte/Plan'], 'umz', words).map((o) => o.label)).toEqual(['Unteraufgabe von Umzug'])
    expect(placeOptions(board, all, ['Projekte/Plan'], 'plan', words).map((o) => o.label)).toEqual(['Notiz Plan'])
  })

  it('makes a topic with what was typed: project, priority, tags and the people the directory knows', () => {
    const made = taskAt(board, 'k', 'todo', fields('Angebot prüfen', { project: 'Haus', priority: 2, due: '2026-12-18', people: ['anna', 'Ben'], tags: ['einkauf'] }), 'neu')!
    expect(made).toMatchObject({
      type: 'batch',
      commands: [
        { type: 'add_node', sheet: 'k', node: 'neu', parent: 'todo', index: 1, text: 'Angebot prüfen @Ben' },
        { type: 'set_task', node: 'neu', task: { status: 'open', due: '2026-12-18', project: 'Haus', priority: 2, assignees: ['p1'] } },
        { type: 'set_tags', node: 'neu', tags: ['einkauf'] },
      ],
    })
    expect((taskAt(board, 'k', 'todo', fields('Nur Text'), 'neu') as { commands: unknown[] }).commands).toHaveLength(2)
    expect(taskAt(board, 'k', 'fehlt', fields('x'), 'neu')).toBeNull()
  })
})

describe('grouping', () => {
  const names = (kind: Parameters<typeof groupTasks>[1]) => groupTasks(all, kind, words).map((g) => `${g.label}: ${g.tasks.map((x) => x.title).join(', ')}`)

  it('by where the tasks lie', () => {
    expect(names('place')).toEqual(['Kanban-Board: Angebote einholen, Entwurf schreiben, Gliederung', 'Notiz Plan: Umzug, Kartons'])
  })

  it('by project, person and status, those without last', () => {
    expect(names('project')).toEqual(['Haus: Angebote einholen, Umzug', 'Ohne Projekt: Entwurf schreiben, Gliederung, Kartons'])
    expect(names('person')).toEqual(['Anna Schmidt: Entwurf schreiben', 'Ben: Kartons', 'Ohne Person: Angebote einholen, Gliederung, Umzug'])
    expect(names('status')).toEqual(['S:open: Angebote einholen, Gliederung, Umzug', 'S:in_progress: Entwurf schreiben', 'S:done: Kartons'])
    expect(groupTasks(all, 'none', words)).toEqual([{ key: '', label: '', tasks: all }])
  })
})
