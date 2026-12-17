import type { Command } from '../generated/Command'
import type { Sheet } from '../generated/Sheet'
import type { Task } from '../generated/Task'
import type { TaskStatus } from '../generated/TaskStatus'

/** A new, open task without any details. */
export const blankTask = (): Task => ({ status: 'open', priority: null, progress: null, start: null, due: null, completed: null, assignees: [], project: '', subject: '' })

/** Done and cancelled tasks are closed: nothing is left to do. */
export const isClosed = (status: TaskStatus) => status === 'done' || status === 'cancelled'

/**
 * The task with a new status. Completing it fills the progress and notes the
 * day; taking it back clears the day (and a progress of 100 %, which would
 * contradict an open task).
 */
export function withStatus(task: Task, status: TaskStatus, today: string): Task {
  if (status === task.status) return task
  if (status === 'done') return { ...task, status, progress: 100, completed: task.completed ?? today }
  return { ...task, status, completed: null, progress: task.status === 'done' && task.progress === 100 ? null : task.progress }
}

/**
 * The key (`sheet/topic`) of the task a task is a subtask of: the topic
 * directly above it, if that is a task. A plain topic in between ends it,
 * as it does for the counter and for completing the task above.
 */
export function taskAbove(sheet: Sheet, id: string): string | null {
  const parent = sheet.nodes[id]?.parent
  return parent && sheet.nodes[parent]?.task ? `${sheet.id}/${parent}` : null
}

/** How many of a task's direct subtasks are done (cancelled ones do not count); null without subtasks. */
export function subtasks(sheet: Sheet, id: string): { done: number; total: number } | null {
  const kids = (sheet.nodes[id]?.children ?? []).map((c) => sheet.nodes[c]?.task).filter((t): t is Task => !!t && t.status !== 'cancelled')
  return kids.length ? { done: kids.filter((t) => t.status === 'done').length, total: kids.length } : null
}

/**
 * Commands that give a task a new status and keep the tasks above it in step:
 * when all subtasks of a task are closed and at least one is done, the task is
 * done as well; when a subtask of a done task is opened again, the task goes
 * back to "in progress". This is handed up as far as it applies.
 */
export function statusCommands(sheet: Sheet, id: string, status: TaskStatus, today: string): Command[] {
  const task = sheet.nodes[id]?.task
  if (!task || task.status === status) return []
  // Statuses as they will be, to judge the tasks above.
  const next = new Map<string, TaskStatus>([[id, status]])
  const statusOf = (n: string) => next.get(n) ?? sheet.nodes[n]?.task?.status
  const commands: Command[] = [{ type: 'set_task', sheet: sheet.id, node: id, task: withStatus(task, status, today) }]
  for (let child = id, parent = sheet.nodes[id]?.parent ?? null; parent; child = parent, parent = sheet.nodes[parent]?.parent ?? null) {
    const above = sheet.nodes[parent]?.task
    // Only an unbroken chain of tasks is kept in step; a plain topic in between ends it.
    if (!above || !next.has(child)) break
    const kids = sheet.nodes[parent].children.map(statusOf).filter((s): s is TaskStatus => !!s)
    const allClosed = kids.every(isClosed)
    const anyDone = kids.some((s) => s === 'done')
    let to: TaskStatus | null = null
    if (allClosed && anyDone && !isClosed(above.status)) to = 'done'
    else if (!allClosed && above.status === 'done') to = 'in_progress'
    if (!to) break
    next.set(parent, to)
    commands.push({ type: 'set_task', sheet: sheet.id, node: parent, task: withStatus(above, to, today) })
  }
  return commands
}

/** One command for `statusCommands` (null when nothing changes). */
export function setStatus(sheet: Sheet, id: string, status: TaskStatus, today: string): Command | null {
  const commands = statusCommands(sheet, id, status, today)
  return commands.length === 0 ? null : commands.length === 1 ? commands[0] : { type: 'batch', commands }
}

/**
 * A new subtask for a topic placed under `parent`: open, with project and
 * subject of the task above. Null when the parent is no task.
 */
export function subtaskFor(sheet: Sheet, parent: string | null): Task | null {
  const above = parent ? sheet.nodes[parent]?.task : null
  return above ? { ...blankTask(), project: above.project, subject: above.subject } : null
}

/**
 * Commands that make the given topics and every topic below them tasks, so a
 * branch marked as a task brings its subtasks along. Topics that are tasks
 * already keep their task; each new subtask takes project and subject of the
 * task directly above it.
 */
export function makeTasks(sheet: Sheet, ids: string[]): Command[] {
  const tasks = new Map<string, Task>()
  const seen = new Set<string>()
  const commands: Command[] = []
  const visit = (id: string, above: Task | null) => {
    const n = sheet.nodes[id]
    if (!n || seen.has(id)) return
    seen.add(id)
    let task = n.task ?? tasks.get(id) ?? null
    if (!task) {
      task = { ...blankTask(), project: above?.project ?? '', subject: above?.subject ?? '' }
      tasks.set(id, task)
      commands.push({ type: 'set_task', sheet: sheet.id, node: id, task })
    }
    for (const c of n.children) visit(c, task)
  }
  // Topmost first, so a branch inside another marked one takes the outer task's project.
  const depth = (id: string) => { let d = 0; for (let p = sheet.nodes[id]?.parent; p; p = sheet.nodes[p]?.parent) d++; return d }
  for (const id of [...ids].sort((a, b) => depth(a) - depth(b))) {
    const parent = sheet.nodes[id]?.parent
    visit(id, parent ? sheet.nodes[parent]?.task ?? tasks.get(parent) ?? null : null)
  }
  return commands
}
