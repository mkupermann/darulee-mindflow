// Task boards. A topic marked as a column (`column_status`) stands for a task
// status; the topics directly below it are its cards. Card and column are
// kept in step here: a card placed in a column takes the column's status, and
// a card whose status changes moves to the column for it. The extra commands
// join the command that caused them, so one undo takes both back.

import type { Command } from '../generated/Command'
import type { Document } from '../generated/Document'
import type { Sheet } from '../generated/Sheet'
import type { Task } from '../generated/Task'
import type { TaskStatus } from '../generated/TaskStatus'
import { blankTask, withStatus } from '../knowledge/tasks'

/** A sheet as it will be once the commands seen so far are applied (only what the rule needs). */
class Draft {
  private parents = new Map<string, string | null>()
  private kids = new Map<string, string[]>()
  private tasks = new Map<string, Task | null>()
  private columns = new Map<string, TaskStatus | null>()
  /** Topics put somewhere, and topics whose task was set, in the order it happened. */
  placed: string[] = []
  set: string[] = []

  readonly sheet: Sheet

  constructor(sheet: Sheet) {
    this.sheet = sheet
  }

  parent(id: string): string | null {
    return this.parents.has(id) ? this.parents.get(id)! : (this.sheet.nodes[id]?.parent ?? null)
  }

  children(parent: string | null): string[] {
    const key = parent ?? ''
    if (!this.kids.has(key)) this.kids.set(key, [...(parent ? (this.sheet.nodes[parent]?.children ?? []) : this.sheet.roots)])
    return this.kids.get(key)!
  }

  task(id: string): Task | null {
    return this.tasks.has(id) ? this.tasks.get(id)! : (this.sheet.nodes[id]?.task ?? null)
  }

  column(id: string | null): TaskStatus | null {
    if (!id) return null
    return this.columns.has(id) ? this.columns.get(id)! : (this.sheet.nodes[id]?.column_status ?? null)
  }

  place(id: string, parent: string | null, index: number, known: boolean) {
    if (known) {
      const old = this.children(this.parent(id))
      const at = old.indexOf(id)
      if (at >= 0) old.splice(at, 1)
    }
    this.children(parent).splice(index, 0, id)
    this.parents.set(id, parent)
    if (!this.placed.includes(id)) this.placed.push(id)
  }

  setTask(id: string, task: Task | null) {
    this.tasks.set(id, task)
    if (!this.set.includes(id)) this.set.push(id)
  }

  setColumn(id: string, status: TaskStatus | null) {
    this.columns.set(id, status)
    // Its cards are now in a column, as if they had been put there.
    if (status) for (const c of this.children(id)) if (!this.placed.includes(c)) this.placed.push(c)
  }

  /** The column next to the card's own that stands for `status`. */
  columnFor(id: string, status: TaskStatus): string | null {
    const own = this.parent(id)
    const current = this.column(own)
    if (!own || !current || current === status) return null
    return this.children(this.parent(own)).find((c) => this.column(c) === status) ?? null
  }
}

function follow(command: Command, drafts: Map<string, Draft | null>, doc: Document) {
  if (command.type === 'batch') {
    for (const c of command.commands) follow(c, drafts, doc)
    return
  }
  if (!('sheet' in command) || typeof command.sheet !== 'string') return
  if (!drafts.has(command.sheet)) {
    const sheet = doc.sheets.find((s) => s.id === command.sheet)
    drafts.set(command.sheet, sheet ? new Draft(sheet) : null)
  }
  const draft = drafts.get(command.sheet)
  if (!draft) return
  switch (command.type) {
    case 'add_node':
      draft.place(command.node, command.parent, command.index, false)
      break
    case 'insert_subtree':
      if (command.nodes[0]) {
        draft.place(command.nodes[0].id, command.nodes[0].parent, command.index, false)
        draft.setTask(command.nodes[0].id, command.nodes[0].task)
        draft.set.pop()
      }
      break
    case 'reparent_node':
      // Reordering within the same parent places nothing anew.
      if (draft.parent(command.node) === command.parent) break
      draft.place(command.node, command.parent, command.index, true)
      break
    case 'set_task':
      draft.setTask(command.node, command.task)
      break
    case 'set_column_status':
      draft.setColumn(command.node, command.status)
      break
    default:
  }
}

/**
 * `command`, followed by whatever keeps cards and columns in step. Returns the
 * very same command when there is nothing to add.
 */
export function withBoardRule(doc: Document, command: Command, today: string): Command {
  const drafts = new Map<string, Draft | null>()
  follow(command, drafts, doc)
  const extra: Command[] = []
  for (const draft of drafts.values()) {
    if (!draft) continue
    const sheet = draft.sheet.id
    // Where a card was put decides; a status set in the same step gives way.
    for (const id of draft.placed) {
      const status = draft.column(draft.parent(id))
      const task = draft.task(id)
      if (!status || task?.status === status) continue
      const next = withStatus(task ?? blankTask(), status, today)
      draft.setTask(id, next)
      extra.push({ type: 'set_task', sheet, node: id, task: next })
    }
    // A card made in a column looks like the cards that are there already.
    for (const id of draft.placed) {
      const column = draft.parent(id)
      if (draft.sheet.nodes[id] || !draft.column(column)) continue
      // Its own column first, then the other columns of the board.
      const columns = [column, ...draft.children(draft.parent(column!)).filter((c) => c !== column && draft.column(c))]
      const model = columns.flatMap((c) => draft.children(c).map((card) => draft.sheet.nodes[card])).find((n) => n && Object.keys(n.style).length > 0)
      if (model) extra.push({ type: 'set_style', target: { type: 'node', sheet, node: id }, style: model.style })
    }
    for (const id of draft.set) {
      if (draft.placed.includes(id)) continue
      const task = draft.task(id)
      const target = task && draft.columnFor(id, task.status)
      if (!target) continue
      const index = draft.children(target).length
      draft.place(id, target, index, true)
      extra.push({ type: 'reparent_node', sheet, node: id, parent: target, index })
    }
  }
  if (!extra.length) return command
  return { type: 'batch', commands: [...(command.type === 'batch' ? command.commands : [command]), ...extra] }
}
