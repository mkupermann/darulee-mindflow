// The task calendar: which tasks are due on which day, what a view shows,
// and what moving a task to another day does. Days are `YYYY-MM-DD` strings
// and all arithmetic is in UTC, so no time zone can shift a date.

import type { Command } from '../generated/Command'
import type { Document } from '../generated/Document'
import type { NoteTask } from '../generated/NoteTask'
import type { NoteTaskFields } from '../generated/NoteTaskFields'
import type { Task } from '../generated/Task'
import type { TaskStatus } from '../generated/TaskStatus'
import { isClosed } from '../knowledge/tasks'

export type CalView = 'day' | 'week' | 'month'

/** What the calendar needs of a task, wherever it is kept. */
export interface Plan {
  status: TaskStatus
  priority: number | null
  start: string | null
  due: string | null
  project: string
  subject: string
}

/** A task on the calendar: a topic of the document, or a checkbox line in a note. */
export interface CalTask {
  /** Unique among all tasks shown. */
  key: string
  /** The sheet of a topic; empty for a task in a note. */
  sheet: string
  /** Where the task is kept, to read: the sheet's or the note's name. */
  sheetName: string
  /** The topic; empty for a task in a note. */
  node: string
  /** The topic's or the line's text on one line. */
  title: string
  task: Plan
  /** Names of the responsible people. */
  people: string[]
  tags: string[]
  /** Present when the task is a line in a note. */
  note?: NoteTask
  /** Key of the task this one is a subtask of: on the map the nearest task above it, in a note the task it is indented under. */
  parent: string | null
  /** Where it lies, outermost first: the sheet and the topics above it (without the main topic), or the note and the tasks above it. */
  path: string[]
}

export interface CalFilter {
  /** Names of people. */
  people: string[]
  statuses: TaskStatus[]
  /** 1–9; 0 stands for tasks without a priority. */
  priorities: number[]
  tags: string[]
  projects: string[]
  subjects: string[]
}

export const NO_FILTER: CalFilter = { people: [], statuses: [], priorities: [], tags: [], projects: [], subjects: [] }

const DAY = 86_400_000
const at = (day: string) => Date.parse(`${day}T00:00:00Z`)
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10)

export const addDays = (day: string, n: number) => iso(at(day) + n * DAY)
export const daysBetween = (from: string, to: string) => Math.round((at(to) - at(from)) / DAY)

/** 0 for Monday … 6 for Sunday. */
const weekday = (day: string) => (new Date(at(day)).getUTCDay() + 6) % 7

export const weekStart = (day: string) => addDays(day, -weekday(day))

/** The ISO 8601 week number: weeks begin on Monday, week 1 holds the year's first Thursday. */
export function isoWeek(day: string): number {
  const thursday = addDays(weekStart(day), 3)
  const firstThursday = addDays(weekStart(`${thursday.slice(0, 4)}-01-04`), 3)
  return daysBetween(firstThursday, thursday) / 7 + 1
}

const daysInMonth = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate()

/** The days a view shows around `anchor`: one, the week's seven, or whole weeks covering the month. */
export function daysOf(view: CalView, anchor: string): string[] {
  if (view === 'day') return [anchor]
  if (view === 'week') return Array.from({ length: 7 }, (_, i) => addDays(weekStart(anchor), i))
  const [y, m] = anchor.split('-').map(Number)
  const first = weekStart(`${anchor.slice(0, 7)}-01`)
  const last = addDays(weekStart(`${anchor.slice(0, 7)}-${String(daysInMonth(y, m)).padStart(2, '0')}`), 6)
  return Array.from({ length: daysBetween(first, last) + 1 }, (_, i) => addDays(first, i))
}

/** The anchor one step on or back. */
export function shift(view: CalView, anchor: string, by: number): string {
  if (view === 'day') return addDays(anchor, by)
  if (view === 'week') return addDays(anchor, 7 * by)
  const [y, m, d] = anchor.split('-').map(Number)
  const months = y * 12 + (m - 1) + by
  const year = Math.floor(months / 12)
  const month = (months % 12) + 1
  return `${year}-${String(month).padStart(2, '0')}-${String(Math.min(d, daysInMonth(year, month))).padStart(2, '0')}`
}

/** Every topic with a task, from all sheets, in the order of the document. */
export function collectTasks(doc: Document): CalTask[] {
  const out: CalTask[] = []
  for (const sheet of doc.sheets) {
    const line = (text: string) => text.split('\n').map((l) => l.trim()).filter(Boolean).join(' ')
    const walk = (id: string, above: string | null, path: string[]) => {
      const n = sheet.nodes[id]
      if (!n) return
      if (n.task)
        out.push({
          parent: above,
          path,
          key: `${sheet.id}/${n.id}`,
          sheet: sheet.id,
          sheetName: sheet.name,
          node: n.id,
          title: n.text.split('\n').map((l) => l.trim()).filter(Boolean).join(' '),
          task: n.task,
          people: n.task.assignees.map((id) => doc.people[id]?.name).filter((name): name is string => !!name),
          tags: n.tags,
        })
      // Only a task directly below a task is its subtask; a plain topic in between ends it.
      const next = n.task ? `${sheet.id}/${n.id}` : null
      // The main topic says what the sheet's name says already.
      const below = n.parent === null ? path : [...path, line(n.text)]
      n.children.forEach((c) => walk(c, next, below))
    }
    sheet.roots.forEach((r) => walk(r, null, [sheet.name]))
  }
  return out
}

/** The checkbox lines of the notes as tasks for the calendar. */
/**
 * The person of the directory a name written in a note means: the full name,
 * or a part of it that only one person has. Anything else stays as written.
 */
export function personName(name: string, people: { name: string }[]): string {
  const fold = (s: string) => s.trim().toLowerCase()
  const wanted = fold(name)
  const full = people.find((p) => fold(p.name) === wanted)
  if (full) return full.name
  const first = people.filter((p) => fold(p.name).split(/\s+/)[0] === wanted)
  if (first.length === 1) return first[0].name
  const part = people.filter((p) => fold(p.name).split(/\s+/).includes(wanted))
  return part.length === 1 ? part[0].name : name
}

/** `people`: the directory of the open document, to tell who a name in a note is. */
export function noteItems(tasks: NoteTask[], people: { name: string }[] = []): CalTask[] {
  const at = new Map(tasks.map((t) => [`${t.note}#${t.line}`, t]))
  const above = (t: NoteTask): string[] => {
    const out: string[] = []
    for (let p = t.parent == null ? undefined : at.get(`${t.note}#${t.parent}`), n = 0; p && n < 50; p = p.parent == null ? undefined : at.get(`${p.note}#${p.parent}`), n++) out.unshift(p.fields.text)
    return out
  }
  return tasks.map((t) => ({
    path: [t.note, ...above(t)],
    key: `note:${t.note}#${t.line}`,
    sheet: '',
    sheetName: t.note.split('/').pop() ?? t.note,
    node: '',
    title: t.fields.text,
    task: t.fields,
    people: [...new Set(t.fields.people.map((n) => personName(n, people)))],
    tags: t.fields.tags,
    note: t,
    parent: t.parent == null ? null : `note:${t.note}#${t.parent}`,
  }))
}

/** The tasks due on a day (null: those without a due date): open ones first, then by priority and name. */
export function dayOf(tasks: CalTask[], day: string | null): CalTask[] {
  return tasks
    .filter((t) => t.task.due === day)
    .sort((a, b) => Number(isClosed(a.task.status)) - Number(isClosed(b.task.status)) || (a.task.priority ?? 10) - (b.task.priority ?? 10) || a.title.localeCompare(b.title))
}

/** What the filters can offer: the people, priorities, tags, projects and subjects that occur on tasks. */
export function optionsOf(tasks: CalTask[]): { people: string[]; priorities: number[]; tags: string[]; projects: string[]; subjects: string[] } {
  const people = new Set<string>()
  const priorities = new Set<number>()
  const tags = new Set<string>()
  const projects = new Set<string>()
  const subjects = new Set<string>()
  for (const t of tasks) {
    t.people.forEach((p) => people.add(p))
    priorities.add(t.task.priority ?? 0)
    t.tags.forEach((tag) => tags.add(tag))
    if (t.task.project) projects.add(t.task.project)
    if (t.task.subject) subjects.add(t.task.subject)
  }
  const sorted = (set: Set<string>) => [...set].sort((a, b) => a.localeCompare(b))
  return {
    people: sorted(people),
    // Highest first; "none" at the end.
    priorities: [...priorities].sort((a, b) => (a || 10) - (b || 10)),
    tags: sorted(tags),
    projects: sorted(projects),
    subjects: sorted(subjects),
  }
}

/** Tasks that pass: any of the chosen values of a kind, and that for every kind something is chosen of. */
export function filterTasks(tasks: CalTask[], f: CalFilter): CalTask[] {
  return tasks.filter(
    (t) =>
      (!f.people.length || t.people.some((p) => f.people.includes(p))) &&
      (!f.statuses.length || f.statuses.includes(t.task.status)) &&
      (!f.priorities.length || f.priorities.includes(t.task.priority ?? 0)) &&
      (!f.tags.length || t.tags.some((tag) => f.tags.includes(tag))) &&
      (!f.projects.length || f.projects.includes(t.task.project)) &&
      (!f.subjects.length || f.subjects.includes(t.task.subject)),
  )
}

/** The task due on another day (null: on none). A start date moves along, so the task keeps its length. */
export function movedTask<T extends { start: string | null; due: string | null }>(task: T, day: string | null): T {
  if (task.due === day) return task
  if (day === null) return { ...task, due: null }
  let start = task.start
  if (start && task.due) start = addDays(start, daysBetween(task.due, day))
  else if (start && start > day) start = day
  return { ...task, start, due: day }
}

/** A task in a note with another status: done gets today as its day, anything else loses it. */
export function noteWithStatus(fields: NoteTaskFields, status: TaskStatus, today: string): NoteTaskFields {
  return { ...fields, status, completed: status === 'done' ? (fields.completed ?? today) : null }
}

/**
 * A new task due on `day`: a topic on the shown sheet, or on the first mind
 * map when a diagram is shown. On a task board it goes into the column for
 * open tasks, otherwise below the sheet's first central topic. Null without a
 * text or without a mind map to put it on.
 */
/** The command that adds a subtask to a task of the map: a topic below it that is an open task. Null without a text or a task to add to. */
export function newSubtask(doc: Document, sheetId: string, parentId: string, text: string, id: string): Command | null {
  const title = text.split(/\s+/).filter(Boolean).join(' ')
  const parent = doc.sheets.find((s) => s.id === sheetId)?.nodes[parentId]
  if (!title || !parent) return null
  const task: Task = { status: 'open', priority: null, progress: null, start: null, due: null, completed: null, assignees: [], project: '', subject: '' }
  return {
    type: 'batch',
    commands: [
      { type: 'add_node', sheet: sheetId, node: id, parent: parent.id, index: parent.children.length, text: title, position: { x: parent.position.x + 180, y: parent.position.y + parent.children.length * 60 } },
      { type: 'set_task', sheet: sheetId, node: id, task },
    ],
  }
}

export function newTask(doc: Document, shown: string, day: string, text: string, id: string): { sheet: string; node: string; command: Command } | null {
  const title = text.trim()
  if (!title) return null
  const usable = (s: Document['sheets'][number]) => s.kind === 'mindmap' && s.roots.length > 0
  const sheet = doc.sheets.find((s) => s.id === shown && usable(s)) ?? doc.sheets.find(usable)
  if (!sheet) return null
  const column = Object.values(sheet.nodes).find((n) => n.column_status === 'open')
  const parent = column ?? sheet.nodes[sheet.roots[0]]
  if (!parent) return null
  const task: Task = { status: 'open', priority: null, progress: null, start: null, due: day, completed: null, assignees: [], project: '', subject: '' }
  return {
    sheet: sheet.id,
    node: id,
    command: {
      type: 'batch',
      commands: [
        // The position counts on free sheets only; automatic layouts place the topic.
        { type: 'add_node', sheet: sheet.id, node: id, parent: parent.id, index: parent.children.length, text: title, position: { x: parent.position.x + 180, y: parent.position.y + parent.children.length * 60 } },
        { type: 'set_task', sheet: sheet.id, node: id, task },
      ],
    },
  }
}
