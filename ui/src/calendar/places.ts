// Where a task lies and where a new one goes: the line that names a task's
// place, the inbox, the places one can choose, and tasks in groups.

import type { Command } from '../generated/Command'
import type { Document } from '../generated/Document'
import type { NoteTaskFields } from '../generated/NoteTaskFields'
import type { Task } from '../generated/Task'
import type { TaskStatus } from '../generated/TaskStatus'
import { personName, type CalTask } from './calendar'

/** A place for a new task: below a topic (a column, a main topic), at the end of a note, or below a task as its subtask. */
export type Place = { kind: 'node'; sheet: string; node: string } | { kind: 'note'; note: string } | { kind: 'task'; key: string }

export interface PlaceOption {
  place: Place
  label: string
  group: 'sheet' | 'note' | 'task'
}

/** The words of the interface this module needs. */
export interface Words {
  note: string
  subtaskOf: string
  noProject: string
  noPerson: string
  status: (s: TaskStatus) => string
}

export type Grouping = 'none' | 'place' | 'project' | 'person' | 'status'
export const GROUPINGS: Grouping[] = ['none', 'place', 'project', 'person', 'status']

export interface Group {
  key: string
  label: string
  tasks: CalTask[]
}

const SEP = ' › '
const leaf = (note: string) => note.split('/').pop() ?? note
const oneLine = (text: string) => text.split('\n').map((l) => l.trim()).filter(Boolean).join(' ')

export const placeKey = (p: Place) => (p.kind === 'node' ? `node:${p.sheet}/${p.node}` : p.kind === 'note' ? `note:${p.note}` : `task:${p.key}`)

/** The name of the sheet or note a task lies in, to read. */
const home = (task: CalTask, words: Words) => (task.note ? `${words.note} ${leaf(task.path[0] ?? task.note.note)}` : (task.path[0] ?? task.sheetName))

/** Where a task lies, as one line; a long way keeps its start and its last two steps. */
export function pathText(task: CalTask, words: Words): string {
  const parts = [home(task, words), ...task.path.slice(1)]
  return (parts.length > 4 ? [parts[0], '…', ...parts.slice(-2)] : parts).join(SEP)
}

const usable = (s: Document['sheets'][number]) => s.kind === 'mindmap' && s.roots.length > 0

/**
 * Where a new task goes when nothing else is chosen: the column for open
 * tasks (on the sheet shown, else on any), else the inbox note when a notes
 * folder is open, else the main topic of a mind map.
 */
export function inboxPlace(doc: Document, shown: string, notes: string[] | null, inboxNote: string): Place | null {
  const sheets = [...doc.sheets.filter((s) => s.id === shown), ...doc.sheets.filter((s) => s.id !== shown)].filter(usable)
  for (const s of sheets) {
    const column = Object.values(s.nodes).find((n) => n.column_status === 'open')
    if (column) return { kind: 'node', sheet: s.id, node: column.id }
  }
  if (notes) return { kind: 'note', note: notes.find((n) => leaf(n) === inboxNote) ?? inboxNote }
  return sheets[0] ? { kind: 'node', sheet: sheets[0].id, node: sheets[0].roots[0] } : null
}

export function placeLabel(doc: Document, tasks: CalTask[], place: Place, words: Words): string {
  if (place.kind === 'note') return `${words.note} ${leaf(place.note)}`
  if (place.kind === 'task') return `${words.subtaskOf} ${tasks.find((x) => x.key === place.key)?.title ?? '?'}`
  const sheet = doc.sheets.find((s) => s.id === place.sheet)
  const node = sheet?.nodes[place.node]
  if (!sheet || !node) return '?'
  const steps: string[] = []
  for (let n: typeof node | undefined = node; n && n.parent !== null; n = sheet.nodes[n.parent]) steps.unshift(oneLine(n.text))
  return [sheet.name, ...steps].join(SEP)
}

/**
 * The places to choose from: of every mind map its columns (or its main
 * topic), then the notes. With something looked for, only what matches,
 * and the tasks that match, to put the new one below them.
 */
export function placeOptions(doc: Document, tasks: CalTask[], notes: string[] | null, query: string, words: Words): PlaceOption[] {
  const out: PlaceOption[] = []
  for (const s of doc.sheets.filter(usable)) {
    const columns = Object.values(s.nodes).filter((n) => n.column_status)
    const order = s.nodes[s.roots[0]]?.children ?? []
    columns.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))
    const targets = columns.length ? columns.map((n) => n.id) : [s.roots[0]]
    for (const node of targets) {
      const place: Place = { kind: 'node', sheet: s.id, node }
      out.push({ place, label: placeLabel(doc, tasks, place, words), group: 'sheet' })
    }
  }
  for (const note of notes ?? []) out.push({ place: { kind: 'note', note }, label: `${words.note} ${leaf(note)}`, group: 'note' })
  const wanted = query.trim().toLowerCase()
  if (!wanted) return out
  const found = tasks
    .filter((x) => x.title.toLowerCase().includes(wanted))
    .slice(0, 8)
    .map((x): PlaceOption => ({ place: { kind: 'task', key: x.key }, label: `${words.subtaskOf} ${x.title}`, group: 'task' }))
  return [...out.filter((o) => o.label.toLowerCase().includes(wanted)), ...found]
}

/**
 * A new task below a topic, with what was typed for it. People the
 * directory knows become responsible; other names stay in the text.
 */
export function taskAt(doc: Document, sheetId: string, parentId: string, fields: NoteTaskFields, id: string): Command | null {
  const sheet = doc.sheets.find((s) => s.id === sheetId)
  const parent = sheet?.nodes[parentId]
  if (!sheet || !parent || !fields.text.trim()) return null
  const directory = Object.values(doc.people)
  const assignees: string[] = []
  const unknown: string[] = []
  for (const name of fields.people) {
    const person = directory.find((p) => p.name === personName(name, directory))
    if (person) assignees.push(person.id)
    else unknown.push(name)
  }
  const text = [fields.text.trim(), ...unknown.map((n) => `@${n}`)].join(' ')
  const task: Task = { status: fields.status, priority: fields.priority, progress: null, start: fields.start, due: fields.due, completed: fields.completed, assignees: [...new Set(assignees)], project: fields.project, subject: fields.subject }
  const commands: Command[] = [
    // The position counts on free sheets only; automatic layouts place the topic.
    { type: 'add_node', sheet: sheetId, node: id, parent: parentId, index: parent.children.length, text, position: { x: parent.position.x + 180, y: parent.position.y + parent.children.length * 60 } },
    { type: 'set_task', sheet: sheetId, node: id, task },
  ]
  if (fields.tags.length) commands.push({ type: 'set_tags', sheet: sheetId, node: id, tags: fields.tags })
  return { type: 'batch', commands }
}

const STATUS_ORDER: TaskStatus[] = ['open', 'in_progress', 'blocked', 'done', 'cancelled']

/** The tasks in groups, each task in the order it came; a task of several people stands with each. */
export function groupTasks(tasks: CalTask[], by: Grouping, words: Words): Group[] {
  if (by === 'none') return [{ key: '', label: '', tasks }]
  const groups = new Map<string, Group>()
  const put = (key: string, label: string, task: CalTask) => {
    const g = groups.get(key) ?? { key, label, tasks: [] }
    g.tasks.push(task)
    groups.set(key, g)
  }
  for (const task of tasks) {
    if (by === 'place') put(task.note ? `note:${task.note.note}` : `sheet:${task.sheet}`, home(task, words), task)
    else if (by === 'project') put(task.task.project, task.task.project || words.noProject, task)
    else if (by === 'status') put(task.task.status, words.status(task.task.status), task)
    else if (task.people.length) task.people.forEach((name) => put(name, name, task))
    else put('', words.noPerson, task)
  }
  const out = [...groups.values()]
  if (by === 'status') return out.sort((a, b) => STATUS_ORDER.indexOf(a.key as TaskStatus) - STATUS_ORDER.indexOf(b.key as TaskStatus))
  if (by === 'place') return out
  return out.sort((a, b) => Number(!a.key) - Number(!b.key) || a.label.localeCompare(b.label))
}
