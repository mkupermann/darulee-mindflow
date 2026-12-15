// The task calendar: which tasks are due on which day, what a view shows,
// and what moving a task to another day does. Days are `YYYY-MM-DD` strings
// and all arithmetic is in UTC, so no time zone can shift a date.

import type { Command } from '../generated/Command'
import type { Document } from '../generated/Document'
import type { Person } from '../generated/Person'
import type { Task } from '../generated/Task'
import type { TaskStatus } from '../generated/TaskStatus'
import { isClosed } from '../knowledge/tasks'

export type CalView = 'day' | 'week' | 'month'

export interface CalTask {
  sheet: string
  sheetName: string
  node: string
  /** The topic's text on one line. */
  title: string
  task: Task
  tags: string[]
}

export interface CalFilter {
  people: string[]
  statuses: TaskStatus[]
  /** 1–9; 0 stands for tasks without a priority. */
  priorities: number[]
  tags: string[]
}

export const NO_FILTER: CalFilter = { people: [], statuses: [], priorities: [], tags: [] }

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
    const walk = (id: string) => {
      const n = sheet.nodes[id]
      if (!n) return
      if (n.task) out.push({ sheet: sheet.id, sheetName: sheet.name, node: n.id, title: n.text.split('\n').map((l) => l.trim()).filter(Boolean).join(' '), task: n.task, tags: n.tags })
      n.children.forEach(walk)
    }
    sheet.roots.forEach(walk)
  }
  return out
}

/** The tasks due on a day (null: those without a due date): open ones first, then by priority and name. */
export function dayOf(tasks: CalTask[], day: string | null): CalTask[] {
  return tasks
    .filter((t) => t.task.due === day)
    .sort((a, b) => Number(isClosed(a.task.status)) - Number(isClosed(b.task.status)) || (a.task.priority ?? 10) - (b.task.priority ?? 10) || a.title.localeCompare(b.title))
}

/** What the filters can offer: the people, priorities and tags that occur on tasks. */
export function optionsOf(tasks: CalTask[], doc: Document): { people: Person[]; priorities: number[]; tags: string[] } {
  const people = new Set<string>()
  const priorities = new Set<number>()
  const tags = new Set<string>()
  for (const t of tasks) {
    t.task.assignees.forEach((p) => people.add(p))
    priorities.add(t.task.priority ?? 0)
    t.tags.forEach((tag) => tags.add(tag))
  }
  return {
    people: [...people].map((id) => doc.people[id]).filter((p): p is Person => !!p).sort((a, b) => a.name.localeCompare(b.name)),
    // Highest first; "none" at the end.
    priorities: [...priorities].sort((a, b) => (a || 10) - (b || 10)),
    tags: [...tags].sort((a, b) => a.localeCompare(b)),
  }
}

/** Tasks that pass: any of the chosen values of a kind, and that for every kind something is chosen of. */
export function filterTasks(tasks: CalTask[], f: CalFilter): CalTask[] {
  return tasks.filter(
    (t) =>
      (!f.people.length || t.task.assignees.some((p) => f.people.includes(p))) &&
      (!f.statuses.length || f.statuses.includes(t.task.status)) &&
      (!f.priorities.length || f.priorities.includes(t.task.priority ?? 0)) &&
      (!f.tags.length || t.tags.some((tag) => f.tags.includes(tag))),
  )
}

/** The task due on another day (null: on none). A start date moves along, so the task keeps its length. */
export function movedTask(task: Task, day: string | null): Task {
  if (task.due === day) return task
  if (day === null) return { ...task, due: null }
  let start = task.start
  if (start && task.due) start = addDays(start, daysBetween(task.due, day))
  else if (start && start > day) start = day
  return { ...task, start, due: day }
}

/**
 * A new task due on `day`: a topic on the shown sheet, or on the first mind
 * map when a diagram is shown. On a task board it goes into the column for
 * open tasks, otherwise below the sheet's first central topic. Null without a
 * text or without a mind map to put it on.
 */
export function newTask(doc: Document, shown: string, day: string, text: string, id: string): { sheet: string; node: string; command: Command } | null {
  const title = text.trim()
  if (!title) return null
  const usable = (s: Document['sheets'][number]) => s.kind === 'mindmap' && s.roots.length > 0
  const sheet = doc.sheets.find((s) => s.id === shown && usable(s)) ?? doc.sheets.find(usable)
  if (!sheet) return null
  const column = Object.values(sheet.nodes).find((n) => n.column_status === 'open')
  const parent = column ?? sheet.nodes[sheet.roots[0]]
  if (!parent) return null
  const task: Task = { status: 'open', priority: null, progress: null, start: null, due: day, completed: null, assignees: [] }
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
