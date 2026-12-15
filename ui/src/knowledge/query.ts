import type { Document } from '../generated/Document'
import type { Node } from '../generated/Node'
import type { NoteTaskFields } from '../generated/NoteTaskFields'
import type { Sheet } from '../generated/Sheet'

/**
 * Search and filter language, shared by the search bar, canvas filter and
 * task list. Terms are combined with AND:
 *
 *   words          appear in title, note, tags or link titles
 *   #tag           has a tag starting with "tag"
 *   @name          a person whose name starts with "name" is involved or assigned
 *   #a,b  @x,y     any of them: commas separate alternatives within one term
 *   ist:aufgabe    is:task / ist:offen is:open / ist:erledigt is:done
 *   ist:notiz      is:note / ist:link is:link / ist:anhang is:attachment
 *   fällig:überfällig due:overdue / fällig:heute due:today / fällig:woche due:week
 *   projekt:name   project:name / thema:name subject:name: the task's project or subject
 *                  starts with it; several of one kind are alternatives
 *
 * Case and accents are ignored. Quotes group words: "neue märkte".
 */
export interface Query {
  words: string[]
  /** Every group must match; within a group one alternative is enough. */
  tags: string[][]
  people: string[][]
  /** Responsible for the topic, own or inherited from the branch. */
  owners: string[]
  is: Set<'task' | 'open' | 'done' | 'note' | 'link' | 'attachment'>
  due: 'overdue' | 'today' | 'week' | null
  /** The task's project starts with one of these; likewise its subject. */
  projects: string[]
  subjects: string[]
}

export function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
}

const IS: Record<string, Query['is'] extends Set<infer T> ? T : never> = {
  aufgabe: 'task', task: 'task',
  offen: 'open', open: 'open',
  erledigt: 'done', done: 'done',
  notiz: 'note', note: 'note',
  link: 'link', links: 'link',
  anhang: 'attachment', attachment: 'attachment',
}
const DUE: Record<string, Query['due']> = {
  uberfallig: 'overdue', overdue: 'overdue',
  heute: 'today', today: 'today',
  woche: 'week', week: 'week',
}

/** Splits a search text into its terms. A `#` or `@` term may list alternatives, each possibly quoted. */
export const queryTokens = (text: string): string[] => text.match(/[#@](?:"[^"]*"|[^\s",]+)(?:,(?:"[^"]*"|[^\s",]+))*|[^\s":]+:"[^"]*"|"[^"]*"|\S+/g) ?? []

/** The words that introduce a project or subject term, in both languages. */
export const FIELD_KEYS = { project: ['projekt', 'project'], subject: ['thema', 'subject'] } as const

/** The alternatives of a `#` or `@` term as written (quotes included), without the sign. */
export const termParts = (token: string): string[] => token.slice(1).match(/"[^"]*"|[^",]+/g) ?? []

const alternatives = (token: string): string[] => termParts(token).map((p) => normalize(p.replace(/^"|"$/g, '')).trim()).filter(Boolean)

export function parseQuery(text: string): Query {
  const q: Query = { words: [], tags: [], people: [], owners: [], is: new Set(), due: null, projects: [], subjects: [] }
  for (const raw of queryTokens(text)) {
    if ((raw.startsWith('#') || raw.startsWith('@')) && raw.length > 1) {
      const group = alternatives(raw)
      if (group.length) (raw.startsWith('#') ? q.tags : q.people).push(group)
      continue
    }
    const token = normalize(raw.replace(/^"|"$/g, ''))
    if (!token) continue
    const [key, quoted] = token.includes(':') ? token.split(/:(.*)/s) : [null, null]
    const value = quoted?.replace(/^"/, '').trim()
    if ((key === 'verantwortlich' || key === 'owner') && value) q.owners.push(value)
    else if ((key === 'projekt' || key === 'project') && value) q.projects.push(value)
    else if ((key === 'thema' || key === 'subject') && value) q.subjects.push(value)
    else if ((key === 'ist' || key === 'is') && value && IS[value]) q.is.add(IS[value])
    else if ((key === 'fallig' || key === 'due') && value && DUE[value]) q.due = DUE[value]
    else q.words.push(token)
  }
  return q
}

export const isEmpty = (q: Query) => !q.words.length && !q.tags.length && !q.people.length && !q.owners.length && !q.is.size && !q.due && !q.projects.length && !q.subjects.length

/** `today` as YYYY-MM-DD in local time. */
export function today(date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`
}

function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  return today(new Date(y, m - 1, d + days))
}

/** `responsible`: the people responsible for the node, own or inherited (defaults to its own). */
export function matches(node: Node, q: Query, doc: Document, now = today(), responsible: string[] = node.owners): boolean {
  const hay = normalize([node.text, node.note, ...node.tags, ...node.links.map((l) => l.title), ...(node.table?.rows.flat() ?? [])].join('\n'))
  if (!q.words.every((w) => hay.includes(w))) return false
  const tags = node.tags.map(normalize)
  if (!q.tags.every((group) => group.some((t) => tags.some((x) => x.startsWith(t))))) return false
  if (q.people.length) {
    const names = [...node.people, ...node.owners, ...(node.task?.assignees ?? [])].map((id) => normalize(doc.people[id]?.name ?? ''))
    if (!q.people.every((group) => group.some((p) => names.some((n) => n.startsWith(p) || n.split(/\s+/).some((part) => part.startsWith(p)))))) return false
  }
  if (q.owners.length) {
    const names = responsible.map((id) => normalize(doc.people[id]?.name ?? ''))
    if (!q.owners.every((p) => names.some((n) => n.startsWith(p) || n.split(/\s+/).some((part) => part.startsWith(p))))) return false
  }
  const task = node.task
  const finished = task?.status === 'done' || task?.status === 'cancelled'
  for (const k of q.is) {
    if (k === 'task' && !task) return false
    if (k === 'open' && (!task || finished)) return false
    if (k === 'done' && task?.status !== 'done') return false
    if (k === 'note' && !node.note.trim()) return false
    if (k === 'link' && !node.links.length) return false
    if (k === 'attachment' && !node.attachments.length) return false
  }
  if (!dueFits(q.due, task?.due ?? null, finished, now)) return false
  return fieldFits(q.projects, task?.project) && fieldFits(q.subjects, task?.subject)
}

function dueFits(wanted: Query['due'], due: string | null, finished: boolean, now: string): boolean {
  if (!wanted) return true
  if (!due || finished) return false
  if (wanted === 'overdue') return due < now
  if (wanted === 'today') return due === now
  return due >= now && due <= addDays(now, 7)
}

const fieldFits = (wanted: string[], value: string | undefined) => !wanted.length || (!!value && wanted.some((w) => normalize(value).startsWith(w)))

const nameFits = (names: string[], wanted: string) => names.some((n) => n.startsWith(wanted) || n.split(/\s+/).some((part) => part.startsWith(wanted)))

/** Whether a task written in a note passes the query. It has no note, links or attachments of its own, and no branch to inherit from. */
export function matchesNoteTask(f: NoteTaskFields, q: Query, now = today()): boolean {
  const hay = normalize([f.text, ...f.tags].join('\n'))
  if (!q.words.every((w) => hay.includes(w))) return false
  const tags = f.tags.map(normalize)
  if (!q.tags.every((group) => group.some((t) => tags.some((x) => x.startsWith(t))))) return false
  const names = f.people.map(normalize)
  if (!q.people.every((group) => group.some((p) => nameFits(names, p)))) return false
  if (q.owners.length) return false
  const finished = f.status === 'done' || f.status === 'cancelled'
  for (const k of q.is) {
    if (k === 'open' && finished) return false
    if (k === 'done' && f.status !== 'done') return false
    if (k === 'note' || k === 'link' || k === 'attachment') return false
  }
  if (!dueFits(q.due, f.due, finished, now)) return false
  return fieldFits(q.projects, f.project) && fieldFits(q.subjects, f.subject)
}

/** Ids of matching nodes plus their ancestors, so a filtered tree stays connected. */
export function withAncestors(sheet: Sheet, ids: Iterable<string>): Set<string> {
  const out = new Set<string>()
  for (const id of ids) {
    let cur: string | null = id
    while (cur && !out.has(cur)) {
      out.add(cur)
      cur = sheet.nodes[cur]?.parent ?? null
    }
  }
  return out
}

export interface Hit {
  sheet: string
  node: string
}

/** All matches in the document, sheet by sheet in tree order. */
export function search(doc: Document, q: Query, now = today()): Hit[] {
  const out: Hit[] = []
  for (const sheet of doc.sheets) {
    // Responsibility is handed down the branch until a topic names its own.
    const stack: [string, string[]][] = [...sheet.roots].reverse().map((id) => [id, []])
    while (stack.length) {
      const [id, inherited] = stack.pop()!
      const node = sheet.nodes[id]
      if (!node) continue
      const responsible = node.owners.length ? node.owners : inherited
      if (matches(node, q, doc, now, responsible)) out.push({ sheet: sheet.id, node: id })
      stack.push(...[...node.children].reverse().map((c): [string, string[]] => [c, responsible]))
    }
  }
  return out
}
