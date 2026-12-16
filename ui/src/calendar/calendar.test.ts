import { describe, expect, it } from 'vitest'
import type { Document } from '../generated/Document'
import type { Node } from '../generated/Node'
import type { Task } from '../generated/Task'
import type { NoteTask } from '../generated/NoteTask'
import { addDays, collectTasks, dayOf, daysOf, filterTasks, isoWeek, movedTask, newTask, noteItems, noteWithStatus, optionsOf, shift, weekStart, type CalFilter, personName, newSubtask } from './calendar'

const task = (extra: Partial<Task> = {}): Task => ({ status: 'open', priority: null, progress: null, start: null, due: null, completed: null, assignees: [], project: '', subject: '', ...extra })
const node = (id: string, extra: Partial<Node> = {}): Node => ({
  id, parent: null, children: [], text: id, position: { x: 0, y: 0 }, collapsed: false, pinned: false, kind: null, size: null, note_ref: null, ink: [], page: null, note_ink: [], study: false, cards: [], reviews: {}, task: null, column_status: null, people: [], owners: [],
  links: [], attachments: [], spans: [], note: '', table: null, tags: [], properties: [], template: null, style: {}, ...extra,
})
const sheet = (id: string, nodes: Node[]) => ({ id, name: id.toUpperCase(), kind: 'mindmap', style: {}, layout: 'tree_right', edges: {}, frames: {}, strokes: [], layers: [], roots: nodes.map((n) => n.id), nodes: Object.fromEntries(nodes.map((n) => [n.id, n])) })
const doc = {
  title: '', theme: 'classic', templates: {}, default_templates: {}, people: { p1: { id: 'p1', name: 'Anna' }, p2: { id: 'p2', name: 'Ben' } },
  sheets: [
    sheet('a', [
      node('kein'),
      node('angebot', { text: 'Angebot\neinholen', task: task({ due: '2026-12-16', priority: 1, assignees: ['p1'], status: 'in_progress', project: 'Hausbau', subject: 'Finanzen' }), tags: ['einkauf'] }),
      node('vertrag', { task: task({ due: '2026-12-18', start: '2026-12-14', priority: 5, assignees: ['p2'] }), tags: ['recht', 'einkauf'] }),
      node('offen', { task: task() }),
    ]),
    sheet('b', [node('fertig', { task: task({ due: '2026-12-16', status: 'done', assignees: ['p1', 'p2'] }) })]),
  ],
} as unknown as Document

const none: CalFilter = { people: [], statuses: [], priorities: [], tags: [], projects: [], subjects: [] }

describe('days of a view', () => {
  it('counts days without minding time zones or month ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
  })

  it('starts the week on Monday and numbers it the ISO way', () => {
    expect(weekStart('2026-12-15')).toBe('2026-12-14')
    expect(weekStart('2026-12-20')).toBe('2026-12-14')
    expect(weekStart('2026-12-14')).toBe('2026-12-14')
    expect(isoWeek('2026-12-15')).toBe(51)
    expect(isoWeek('2027-01-01')).toBe(53)
    expect(isoWeek('2027-01-04')).toBe(1)
  })

  it('gives one day, the seven of a week, or whole weeks around a month', () => {
    expect(daysOf('day', '2026-12-15')).toEqual(['2026-12-15'])
    expect(daysOf('week', '2026-12-17')).toEqual(['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20'])
    const month = daysOf('month', '2026-12-15')
    expect(month[0]).toBe('2026-11-30')
    expect(month[month.length - 1]).toBe('2027-01-03')
    expect(month).toHaveLength(35)
    // February 2027 begins on a Monday and takes exactly four weeks.
    expect(daysOf('month', '2027-02-10')).toHaveLength(28)
  })

  it('steps by a day, a week or a month', () => {
    expect(shift('day', '2026-12-31', 1)).toBe('2027-01-01')
    expect(shift('week', '2026-12-15', -1)).toBe('2026-12-08')
    expect(shift('month', '2026-12-15', 1)).toBe('2027-01-15')
    // The 31st has no counterpart in a shorter month: the last day of that month.
    expect(shift('month', '2027-01-31', 1)).toBe('2027-02-28')
  })
})

describe('tasks on the calendar', () => {
  const all = collectTasks(doc)

  it('are the topics with a task from every sheet, on the day they are due', () => {
    expect(all.map((t) => [t.sheet, t.node, t.title])).toEqual([
      ['a', 'angebot', 'Angebot einholen'],
      ['a', 'vertrag', 'vertrag'],
      ['a', 'offen', 'offen'],
      ['b', 'fertig', 'fertig'],
    ])
    expect(all[0].sheetName).toBe('A')
    expect(dayOf(all, '2026-12-16').map((t) => t.node)).toEqual(['angebot', 'fertig'])
    // Without a due date a task is on no day.
    expect(dayOf(all, null).map((t) => t.node)).toEqual(['offen'])
  })

  it('are sorted within a day: open before closed, then by priority', () => {
    const day = dayOf([...all].reverse(), '2026-12-16')
    expect(day.map((t) => t.node)).toEqual(['angebot', 'fertig'])
  })

  it('offer the people, priorities and tags that occur', () => {
    const o = optionsOf(all)
    expect(o.people).toEqual(['Anna', 'Ben'])
    expect(o.priorities).toEqual([1, 5, 0])
    expect(o.tags).toEqual(['einkauf', 'recht'])
    expect([o.projects, o.subjects]).toEqual([['Hausbau'], ['Finanzen']])
  })

  it('are filtered: any of one kind, all kinds together', () => {
    const ids = (f: Partial<CalFilter>) => filterTasks(all, { ...none, ...f }).map((t) => t.node)
    expect(ids({})).toEqual(['angebot', 'vertrag', 'offen', 'fertig'])
    // People are filtered by name, so tasks in notes take part.
    expect(ids({ people: ['Anna'] })).toEqual(['angebot', 'fertig'])
    expect(ids({ people: ['Anna', 'Ben'] })).toEqual(['angebot', 'vertrag', 'fertig'])
    expect(ids({ projects: ['Hausbau'] })).toEqual(['angebot'])
    expect(ids({ subjects: ['Finanzen'], projects: ['Umzug'] })).toEqual([])
    expect(ids({ statuses: ['open'] })).toEqual(['vertrag', 'offen'])
    expect(ids({ people: ['Anna'], statuses: ['done'] })).toEqual(['fertig'])
    expect(ids({ priorities: [1] })).toEqual(['angebot'])
    // 0 stands for "no priority".
    expect(ids({ priorities: [0, 5] })).toEqual(['vertrag', 'offen', 'fertig'])
    expect(ids({ tags: ['recht'] })).toEqual(['vertrag'])
    expect(ids({ tags: ['einkauf'], people: ['Ben'] })).toEqual(['vertrag'])
  })

  it('get a new due date when moved, and keep their length', () => {
    expect(movedTask(task({ due: '2026-12-16' }), '2026-12-20').due).toBe('2026-12-20')
    // Start and due move together.
    expect(movedTask(task({ start: '2026-12-14', due: '2026-12-18' }), '2026-12-21')).toMatchObject({ start: '2026-12-17', due: '2026-12-21' })
    // A first due date before the start: the start gives way.
    expect(movedTask(task({ start: '2026-12-14' }), '2026-12-10')).toMatchObject({ start: '2026-12-10', due: '2026-12-10' })
    expect(movedTask(task({ start: '2026-12-14' }), '2026-12-20')).toMatchObject({ start: '2026-12-14', due: '2026-12-20' })
    // Taken off the calendar.
    expect(movedTask(task({ start: '2026-12-14', due: '2026-12-18' }), null)).toMatchObject({ start: '2026-12-14', due: null })
    // Nothing else changes, and the same day changes nothing at all.
    const t = task({ due: '2026-12-16', priority: 3, assignees: ['p1'], status: 'blocked' })
    expect(movedTask(t, '2026-12-17')).toEqual({ ...t, due: '2026-12-17' })
    expect(movedTask(t, '2026-12-16')).toBe(t)
  })
})

describe('a new task from the calendar', () => {
  const column = (id: string, status: 'open' | 'done', children: string[]) => node(id, { parent: 'board', children, column_status: status })
  const board = {
    ...doc,
    sheets: [
      { ...sheet('d', [node('pool')]), kind: 'bpmn' },
      { ...sheet('k', [node('board', { children: ['todo', 'fertig'] }), column('todo', 'open', ['alt']), column('fertig', 'done', []), node('alt', { parent: 'todo' })]), roots: ['board'] },
    ],
  } as unknown as Document

  it('is a topic due that day, below the central topic of the sheet', () => {
    const made = newTask(doc, 'b', '2026-12-18', '  Rechnung stellen ', 'neu')!
    expect(made.sheet).toBe('b')
    expect(made.command).toEqual({
      type: 'batch',
      commands: [
        { type: 'add_node', sheet: 'b', node: 'neu', parent: 'fertig', index: 0, text: 'Rechnung stellen', position: { x: 180, y: 0 } },
        { type: 'set_task', sheet: 'b', node: 'neu', task: task({ due: '2026-12-18' }) },
      ],
    })
  })

  it('goes into the column for open tasks on a board, after the cards there', () => {
    const made = newTask(board, 'k', '2026-12-18', 'Neu', 'neu')!
    expect(made.command).toMatchObject({ commands: [{ parent: 'todo', index: 1 }, { task: { status: 'open', due: '2026-12-18' } }] })
  })

  it('goes to the first mind map when a diagram is shown, and needs a text', () => {
    expect(newTask(board, 'd', '2026-12-18', 'Neu', 'neu')!.sheet).toBe('k')
    expect(newTask(doc, 'b', '2026-12-18', '   ', 'neu')).toBeNull()
    const diagrams = { ...board, sheets: [board.sheets[0]] } as unknown as Document
    expect(newTask(diagrams, 'd', '2026-12-18', 'Neu', 'neu')).toBeNull()
  })
})

describe('tasks written in notes', () => {
  const line = (note: string, n: number, fields: Partial<NoteTask['fields']>): NoteTask => ({
    note,
    line: n,
    raw: '- [ ] x',
    parent: null,
    fields: { text: 'x', status: 'open', priority: null, start: null, due: null, completed: null, people: [], tags: [], project: '', subject: '', ...fields },
  })
  const notes = [line('Kunden/Nord', 3, { text: 'Besuch planen', due: '2026-12-16', people: ['Anna'], tags: ['vertrieb'], project: 'Hausbau' }), line('Plan', 0, { text: 'Ohne Termin', priority: 2 })]

  it('stand on the calendar beside the tasks of the map', () => {
    const items = noteItems(notes)
    expect(items.map((t) => [t.key, t.sheetName, t.title, t.node])).toEqual([
      ['note:Kunden/Nord#3', 'Nord', 'Besuch planen', ''],
      ['note:Plan#0', 'Plan', 'Ohne Termin', ''],
    ])
    const all = [...collectTasks(doc), ...items]
    expect(dayOf(all, '2026-12-16').map((t) => t.title)).toEqual(['Angebot einholen', 'Besuch planen', 'fertig'])
    expect(filterTasks(all, { ...none, people: ['Anna'], projects: ['Hausbau'] }).map((t) => t.title)).toEqual(['Angebot einholen', 'Besuch planen'])
    expect(optionsOf(all).tags).toEqual(['einkauf', 'recht', 'vertrieb'])
  })

  it('move like the others, and done gets its day', () => {
    expect(movedTask(notes[0].fields, '2026-12-20')).toEqual({ ...notes[0].fields, due: '2026-12-20' })
    expect(noteWithStatus(notes[0].fields, 'done', '2026-12-15')).toMatchObject({ status: 'done', completed: '2026-12-15' })
    expect(noteWithStatus({ ...notes[0].fields, status: 'done', completed: '2026-12-01' }, 'open', '2026-12-15')).toMatchObject({ status: 'open', completed: null })
  })
})

describe('people named in notes', () => {
  const directory = [{ name: 'Anna Schmidt' }, { name: 'Ben' }, { name: 'Anna-Lena Kurz' }, { name: 'Carla Schmidt' }]

  it('are the people of the directory when the name says which one', () => {
    expect(['anna schmidt', 'BEN', 'Carla', 'Kurz', 'Anna-Lena'].map((n) => personName(n, directory))).toEqual(['Anna Schmidt', 'Ben', 'Carla Schmidt', 'Anna-Lena Kurz', 'Anna-Lena Kurz'])
    // "Anna" is the first name of one person only; "Schmidt" fits two, "Dora" none.
    expect(['Anna', 'Schmidt', 'Dora'].map((n) => personName(n, directory))).toEqual(['Anna Schmidt', 'Schmidt', 'Dora'])
  })

  it('so a task in a note stands with the same person as a task of the map', () => {
    const one = { note: 'Plan', line: 0, raw: '- [ ] a @Anna', parent: null, fields: { text: 'a', status: 'open' as const, priority: null, start: null, due: null, completed: null, people: ['Anna', 'Dora'], tags: [], project: '', subject: '' } }
    const item = noteItems([one], directory)[0]
    expect(item.people).toEqual(['Anna Schmidt', 'Dora'])
    // What is written in the note stays as it is.
    expect(item.note?.fields.people).toEqual(['Anna', 'Dora'])
  })
})

describe('subtasks', () => {
  it('a task of the map is a subtask of the task directly above it, a task in a note of the line it is indented under', () => {
    const tree = {
      sheets: [
        {
          id: 's', name: 'S', roots: ['r'],
          nodes: {
            r: { id: 'r', text: 'Plan', children: ['a'], parent: null, tags: [], task: null },
            a: { id: 'a', text: 'Umzug', children: ['n', 'a2'], parent: 'r', tags: [], task: { status: 'open', due: null, assignees: [] } },
            n: { id: 'n', text: 'Hinweis', children: ['a1'], parent: 'a', tags: [], task: null },
            a1: { id: 'a1', text: 'Kartons', children: [], parent: 'n', tags: [], task: { status: 'done', due: null, assignees: [] } },
            a2: { id: 'a2', text: 'Wagen', children: [], parent: 'a', tags: [], task: { status: 'open', due: null, assignees: [] } },
          },
        },
      ],
      people: {},
    } as never
    // A plain topic in between ("Hinweis") ends it: "Kartons" stands for itself.
    expect(collectTasks(tree).map((t) => [t.key, t.parent])).toEqual([['s/a', null], ['s/a1', null], ['s/a2', 's/a']])
    const fields = { text: 'x', status: 'open' as const, priority: null, start: null, due: null, completed: null, people: [], tags: [], project: '', subject: '' }
    const inNotes = [
      { note: 'Ablage/Plan', line: 2, raw: '', fields, parent: null },
      { note: 'Ablage/Plan', line: 3, raw: '', fields, parent: 2 },
    ]
    expect(noteItems(inNotes).map((t) => [t.key, t.parent])).toEqual([['note:Ablage/Plan#2', null], ['note:Ablage/Plan#3', 'note:Ablage/Plan#2']])
  })

  it('a new subtask of a task of the map is a topic below it, itself a task', () => {
    const made = newSubtask(doc, 'a', 'angebot', '  Schlüssel abgeben ', 'neu')
    expect(made).toEqual({
      type: 'batch',
      commands: [
        { type: 'add_node', sheet: 'a', node: 'neu', parent: 'angebot', index: 0, text: 'Schlüssel abgeben', position: { x: 180, y: 0 } },
        { type: 'set_task', sheet: 'a', node: 'neu', task: task() },
      ],
    })
    expect(newSubtask(doc, 'a', 'angebot', '  ', 'neu')).toBeNull()
    expect(newSubtask(doc, 'a', 'fehlt', 'x', 'neu')).toBeNull()
  })
})
