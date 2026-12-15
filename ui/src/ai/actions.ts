// What an assistant wants changed. It cannot change anything itself: it ends
// its answer with a fenced block named `mindflow` that lists actions, and the
// app carries them out, at once ("auto") or after the user approves ("ask").

import { outlineToClip, type Clip } from '../clipboard'
import type { Locale } from '../i18n'
import type { TaskStatus } from '../generated/TaskStatus'
import { blankTask } from '../knowledge/tasks'

/** What an assistant may set on a task; a field left out stays as it is. */
export interface TaskPatch {
  status?: TaskStatus
  priority?: number | null
  start?: string | null
  due?: string | null
  project?: string
  subject?: string
}

export interface ProposedTopic {
  text: string
  note?: string
  /** true: a plain open task; an object: with what it says. */
  task?: boolean | TaskPatch
  children?: ProposedTopic[]
}

export type AiAction =
  | { type: 'add_topics'; parent: string; topics: ProposedTopic[] }
  | { type: 'set_text'; topic: string; text: string }
  | { type: 'set_note'; topic: string; note: string; mode: 'append' | 'replace' }
  /** `task`: a topic (`t3`) or a task written in a note (`n2`). */
  | { type: 'set_task'; task: string; patch: TaskPatch }
  /** `name` null: the note that is open. */
  | { type: 'write_note'; name: string | null; content: string; mode: 'create' | 'append' | 'replace' }

export type AiMode = 'auto' | 'ask'

export interface ParsedReply {
  /** The answer without the action blocks. */
  text: string
  actions: AiAction[]
  /** Blocks or actions that could not be read. */
  problems: string[]
  /** A block has begun and is not closed yet (the answer is still arriving). */
  pending: boolean
}

const str = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0

const STATUSES: TaskStatus[] = ['open', 'in_progress', 'blocked', 'done', 'cancelled']
const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))

/** The fields of a task an answer names, each only when it is well-formed. */
function taskPatch(o: Record<string, unknown>): TaskPatch {
  const patch: TaskPatch = {}
  if (STATUSES.includes(o.status as TaskStatus)) patch.status = o.status as TaskStatus
  for (const k of ['start', 'due'] as const) if (o[k] === null || isDay(o[k])) patch[k] = o[k] as string | null
  if (o.priority === null || (Number.isInteger(o.priority) && (o.priority as number) >= 1 && (o.priority as number) <= 9)) patch.priority = o.priority as number | null
  for (const k of ['project', 'subject'] as const) if (typeof o[k] === 'string') patch[k] = (o[k] as string).replace(/\s+/g, ' ').trim()
  return patch
}

function topic(v: unknown, depth = 0): ProposedTopic | null {
  if (typeof v === 'string') return str(v) ? { text: v.trim() } : null
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  if (!str(o.text)) return null
  const out: ProposedTopic = { text: o.text.trim() }
  if (str(o.note)) out.note = o.note
  if (o.task === true) out.task = true
  else if (o.task && typeof o.task === 'object') out.task = taskPatch(o.task as Record<string, unknown>)
  if (Array.isArray(o.children) && depth < 8) {
    const children = o.children.map((c) => topic(c, depth + 1)).filter((c): c is ProposedTopic => !!c)
    if (children.length) out.children = children
  }
  return out
}

function action(v: unknown): AiAction | string {
  if (!v || typeof v !== 'object') return 'not an action'
  const o = v as Record<string, unknown>
  switch (o.type) {
    case 'add_topics': {
      const topics = Array.isArray(o.topics) ? o.topics.map((t) => topic(t)).filter((t): t is ProposedTopic => !!t) : []
      if (!topics.length) return 'add_topics without topics'
      return { type: 'add_topics', parent: str(o.parent) ? o.parent.trim() : 'selection', topics }
    }
    case 'set_text':
      return str(o.topic) && str(o.text) ? { type: 'set_text', topic: o.topic.trim(), text: o.text.trim() } : 'set_text needs topic and text'
    case 'set_note':
      return str(o.topic) && typeof o.note === 'string' ? { type: 'set_note', topic: o.topic.trim(), note: o.note, mode: o.mode === 'replace' ? 'replace' : 'append' } : 'set_note needs topic and note'
    case 'set_task': {
      const patch = taskPatch(o)
      return str(o.task) && Object.keys(patch).length ? { type: 'set_task', task: o.task.trim().replace(/^\[|\]$/g, ''), patch } : 'set_task needs a task and something to set'
    }
    case 'write_note': {
      if (typeof o.content !== 'string') return 'write_note needs content'
      const name = str(o.name) ? o.name.trim().replace(/\.md$/i, '') : null
      const mode = o.mode === 'create' || o.mode === 'replace' ? o.mode : 'append'
      if (mode === 'create' && !name) return 'write_note with mode create needs a name'
      return { type: 'write_note', name, content: o.content, mode }
    }
    default:
      return `unknown action: ${String(o.type)}`
  }
}

/** Splits an answer into what is shown and what is to be done. */
export function parseReply(reply: string): ParsedReply {
  const actions: AiAction[] = []
  const problems: string[] = []
  let pending = false
  const kept: string[] = []
  const lines = reply.split('\n')
  for (let i = 0; i < lines.length; i++) {
    if (!/^\s*```mindflow\s*$/.test(lines[i])) {
      kept.push(lines[i])
      continue
    }
    let end = i + 1
    while (end < lines.length && !/^\s*```\s*$/.test(lines[end])) end++
    if (end >= lines.length) {
      pending = true
      break
    }
    try {
      const data: unknown = JSON.parse(lines.slice(i + 1, end).join('\n'))
      const list = data && typeof data === 'object' && Array.isArray((data as { actions?: unknown }).actions) ? (data as { actions: unknown[] }).actions : Array.isArray(data) ? data : [data]
      for (const item of list) {
        const a = action(item)
        if (typeof a === 'string') problems.push(a)
        else actions.push(a)
      }
    } catch {
      problems.push('a block of changes was not valid JSON')
    }
    i = end
  }
  const text = kept.join('\n').replace(/\n{3,}/g, '\n\n').trim()
  return { text, actions, problems, pending }
}

/** Whether an action waits for the user. Replacing a whole note file cannot be undone, so it always does. */
export function needsApproval(a: AiAction, mode: AiMode): boolean {
  return mode === 'ask' || (a.type === 'write_note' && a.mode === 'replace')
}

const count = (topics: ProposedTopic[]): number => topics.reduce((n, t) => n + 1 + count(t.children ?? []), 0)

/** An action in the user's words, for the card that offers or reports it. `names`: short name → topic text. */
export function describeAction(a: AiAction, names: Map<string, string>, locale: Locale): string {
  const de = locale === 'de'
  const q = (s: string) => (de ? `„${s}“` : `“${s}”`)
  const of = (ref: string) => (ref === 'selection' ? (de ? 'dem gewählten Thema' : 'the selected topic') : ref === 'root' ? (de ? 'dem Zentralthema' : 'the central topic') : q(names.get(ref) ?? ref))
  switch (a.type) {
    case 'add_topics': {
      const n = count(a.topics)
      return de ? `${n} ${n === 1 ? 'Thema' : 'Themen'} unter ${of(a.parent)} anlegen` : `Add ${n} ${n === 1 ? 'topic' : 'topics'} under ${of(a.parent)}`
    }
    case 'set_text':
      return de ? `${of(a.topic)} umbenennen in ${q(a.text)}` : `Rename ${of(a.topic)} to ${q(a.text)}`
    case 'set_note':
      return de ? `Notiz von ${of(a.topic)} ${a.mode === 'replace' ? 'ersetzen' : 'ergänzen'}` : `${a.mode === 'replace' ? 'Replace' : 'Add to'} the note of ${of(a.topic)}`
    case 'set_task': {
      const status = { open: ['offen', 'open'], in_progress: ['in Arbeit', 'in progress'], blocked: ['blockiert', 'blocked'], done: ['erledigt', 'done'], cancelled: ['abgebrochen', 'cancelled'] }
      const p = a.patch
      const parts = [
        p.status && (de ? `Status ${status[p.status][0]}` : `status ${status[p.status][1]}`),
        p.start !== undefined && (p.start ? (de ? `Beginn ${p.start}` : `start ${p.start}`) : de ? 'ohne Beginn' : 'no start'),
        p.due !== undefined && (p.due ? (de ? `fällig ${p.due}` : `due ${p.due}`) : de ? 'ohne Fälligkeit' : 'no due date'),
        p.priority !== undefined && (p.priority ? (de ? `Priorität ${p.priority}` : `priority ${p.priority}`) : de ? 'ohne Priorität' : 'no priority'),
        p.project !== undefined && (p.project ? (de ? `Projekt ${p.project}` : `project ${p.project}`) : de ? 'ohne Projekt' : 'no project'),
        p.subject !== undefined && (p.subject ? (de ? `Thema ${p.subject}` : `subject ${p.subject}`) : de ? 'ohne Thema' : 'no subject'),
      ].filter(Boolean)
      return `${de ? 'Aufgabe' : 'Change the task'} ${q(names.get(a.task) ?? a.task)}${de ? ' ändern' : ''}: ${parts.join(', ')}`
    }
    case 'write_note': {
      if (a.mode === 'create') return de ? `Notiz ${q(a.name ?? '')} anlegen` : `Create the note ${q(a.name ?? '')}`
      const which = a.name ? (de ? `der Notiz ${q(a.name)}` : `the note ${q(a.name)}`) : de ? 'der offenen Notiz' : 'the open note'
      if (a.mode === 'replace') return de ? `Text ${which} ersetzen` : `Replace the text of ${which}`
      return de ? `Text an ${a.name ? `die Notiz ${q(a.name)}` : 'die offene Notiz'} anhängen` : `Append text to ${which}`
    }
  }
}

/** Proposed topics as branches like pasted ones, with their notes and tasks. */
export function topicsToClip(topics: ProposedTopic[], newId: () => string): Clip | null {
  const flat: { text: string; depth: number; from: ProposedTopic }[] = []
  const walk = (t: ProposedTopic, depth: number) => {
    flat.push({ text: t.text, depth, from: t })
    t.children?.forEach((c) => walk(c, depth + 1))
  }
  topics.forEach((t) => walk(t, 0))
  const clip = outlineToClip(flat, newId)
  if (!clip) return null
  // The branches list their topics in the order of the outline.
  clip.branches.flat().forEach((n, i) => {
    const from = flat[i]?.from
    if (!from) return
    if (from.note) n.note = from.note
    if (from.task) n.task = { ...blankTask(), ...(from.task === true ? {} : from.task) }
  })
  return clip
}
