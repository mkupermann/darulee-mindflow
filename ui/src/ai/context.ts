// What the assistant is given to look at: what the user sees to the left of
// the chat. A map goes along as an outline whose topics carry short names
// (`t1`, `t2` …), so the assistant can say which topic a change is for.

import type { Person } from '../generated/Person'
import type { Sheet } from '../generated/Sheet'
import type { NoteTask } from '../generated/NoteTask'
import type { CalTask } from '../calendar/calendar'

export interface Gathered {
  kind: 'map' | 'note' | 'file' | 'none'
  /** What it is about, for the line above the input: a topic, a sheet, a note, a file. */
  title: string
  /** The text sent to the assistant. */
  text: string
  /** Topics in the text; 0 for notes and files. */
  count: number
  /** Short name in the text → topic id. */
  refs: Map<string, string>
  /** The topic changes go to when the assistant names none: the selected one. */
  focus: string | null
  truncated: boolean
  /** A file whose content cannot be handed over (PDF, picture, video, sound). */
  unreadable?: boolean
  /** Short name in the text → a task written in a note (`n1`, `n2` …). */
  noteRefs?: Map<string, NoteTask>
}

export const NO_CONTEXT: Gathered = { kind: 'none', title: '', text: '', count: 0, refs: new Map(), focus: null, truncated: false }

/** Most text of a note or file that goes along. */
const MAX_TEXT = 30_000
const MAX_NOTE = 400

const oneLine = (text: string, join = ' ') => text.split('\n').map((l) => l.trim()).filter(Boolean).join(join)

const taskFacts = (lead: string, task: { due: string | null; priority: number | null; project: string; subject: string }, by: string[]) =>
  [lead, task.due ? `due ${task.due}` : '', task.priority != null ? `priority ${task.priority}` : '', task.project ? `project ${task.project}` : '', task.subject ? `subject ${task.subject}` : '', by.length ? `by ${by.join(', ')}` : '']
    .filter(Boolean)
    .join(', ')

/**
 * All tasks, as the calendar shows them. Tasks of the sheet in front are
 * named `t1` …, tasks written in notes `n1` …; those the assistant can change.
 */
export function tasksContext(tasks: CalTask[], shown: string, title: string, limit = 300): Gathered {
  const refs = new Map<string, string>()
  const noteRefs = new Map<string, NoteTask>()
  const lines = tasks.slice(0, limit).map((task) => {
    let name = ''
    if (task.note) {
      name = `n${noteRefs.size + 1}`
      noteRefs.set(name, task.note)
    } else if (task.sheet === shown) {
      name = `t${refs.size + 1}`
      refs.set(name, task.node)
    }
    const facts = [taskFacts(task.task.status, task.task, task.people), task.tags.length ? `tags: ${task.tags.join(', ')}` : ''].filter(Boolean).join(', ')
    const where = task.note ? `note "${task.note.note}"` : `sheet "${task.sheetName}"`
    return `- ${name ? `[${name}] ` : ''}${oneLine(task.title, ' / ')} {${facts}; ${where}}`
  })
  if (tasks.length > limit) lines.push(`(${tasks.length - limit} more tasks left out)`)
  return { kind: 'map', title, text: ['All tasks of the open document and of the notes folder:', ...lines].join('\n'), count: Math.min(tasks.length, limit), refs, focus: null, truncated: tasks.length > limit, noteRefs }
}

/** The sheet as an outline, or the selected branches of it. */
export function mapContext(sheet: Sheet, selected: string[], people: Record<string, Person> | undefined, limit = 300): Gathered {
  const chosen = new Set(selected.filter((id) => sheet.nodes[id]))
  // A topic inside a selected branch comes with that branch.
  const insideChosen = (id: string) => {
    for (let p = sheet.nodes[id]?.parent; p; p = sheet.nodes[p]?.parent) if (chosen.has(p)) return true
    return false
  }
  const roots = chosen.size ? [...chosen].filter((id) => !insideChosen(id)) : sheet.roots
  // In the order of the map, not of the clicks.
  const order = new Map<string, number>()
  const number = (id: string) => {
    order.set(id, order.size)
    for (const c of sheet.nodes[id]?.children ?? []) number(c)
  }
  sheet.roots.forEach(number)
  roots.sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0))

  const refs = new Map<string, string>()
  const lines: string[] = []
  let left = 0
  const walk = (id: string, depth: number) => {
    const n = sheet.nodes[id]
    if (!n) return
    if (refs.size >= limit) {
      left++
      n.children.forEach((c) => walk(c, depth + 1))
      return
    }
    const name = `t${refs.size + 1}`
    refs.set(name, id)
    const facts: string[] = []
    if (n.task) {
      const by = n.task.assignees.map((p) => people?.[p]?.name).filter(Boolean)
      facts.push(taskFacts(`task: ${n.task.status}`, n.task, by as string[]))
    }
    if (n.tags.length) facts.push(`tags: ${n.tags.join(', ')}`)
    const pad = '  '.repeat(depth)
    lines.push(`${pad}- [${name}] ${oneLine(n.text, ' / ')}${facts.length ? ` {${facts.join('; ')}}` : ''}`)
    if (n.note.trim()) {
      const note = oneLine(n.note)
      lines.push(`${pad}  note: ${note.length > MAX_NOTE ? `${note.slice(0, MAX_NOTE)} …` : note}`)
    }
    n.children.forEach((c) => walk(c, depth + 1))
  }
  roots.forEach((r) => walk(r, 0))
  if (left) lines.push(`(${left} more topics left out)`)

  const kind = sheet.kind === 'mindmap' ? 'mind map' : sheet.kind
  let head = `Sheet "${sheet.name}" (${kind}), all topics:`
  let title = sheet.name
  if (chosen.size) {
    const path: string[] = []
    for (let p = sheet.nodes[roots[0]]?.parent; p; p = sheet.nodes[p]?.parent) path.unshift(oneLine(sheet.nodes[p].text, ' / '))
    head = `Sheet "${sheet.name}" (${kind}), selected ${roots.length > 1 ? 'branches' : 'branch'}${path.length ? ` (path: ${path.join(' › ')})` : ''}:`
    title = oneLine(sheet.nodes[roots[0]].text, ' / ')
  }
  return { kind: 'map', title, text: [head, ...lines].join('\n'), count: refs.size, refs, focus: chosen.size ? roots[0] : null, truncated: left > 0 }
}

const clipped = (text: string) => (text.length > MAX_TEXT ? { text: `${text.slice(0, MAX_TEXT)}\n… (cut off)`, truncated: true } : { text, truncated: false })

export function noteContext(name: string, content: string): Gathered {
  const c = clipped(content)
  return { ...NO_CONTEXT, kind: 'note', title: name, text: `Note "${name}" (Markdown):\n\n${c.text}`, truncated: c.truncated }
}

/** A file of the note folder: its text when it is a text file, otherwise only that it is there. */
export function fileContext(name: string, kind: string, content: string | null): Gathered {
  if (content === null) return { ...NO_CONTEXT, kind: 'file', title: name, text: `File "${name}" (${kind}). Its content is not available to you.`, unreadable: true }
  const c = clipped(content)
  return { ...NO_CONTEXT, kind: 'file', title: name, text: `File "${name}" (${kind}):\n\n${c.text}`, truncated: c.truncated }
}
