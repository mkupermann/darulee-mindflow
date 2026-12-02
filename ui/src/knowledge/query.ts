import type { Document } from '../generated/Document'
import type { Node } from '../generated/Node'
import type { Sheet } from '../generated/Sheet'

/**
 * Search and filter language, shared by the search bar, canvas filter and
 * task list. Terms are combined with AND:
 *
 *   words          appear in title, note, tags or link titles
 *   #tag           has a tag starting with "tag"
 *   @name          a person whose name starts with "name" is involved or assigned
 *   ist:aufgabe    is:task / ist:offen is:open / ist:erledigt is:done
 *   ist:notiz      is:note / ist:link is:link / ist:anhang is:attachment
 *   fällig:überfällig due:overdue / fällig:heute due:today / fällig:woche due:week
 *
 * Case and accents are ignored. Quotes group words: "neue märkte".
 */
export interface Query {
  words: string[]
  tags: string[]
  people: string[]
  /** Responsible for the topic, own or inherited from the branch. */
  owners: string[]
  is: Set<'task' | 'open' | 'done' | 'note' | 'link' | 'attachment'>
  due: 'overdue' | 'today' | 'week' | null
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

export function parseQuery(text: string): Query {
  const q: Query = { words: [], tags: [], people: [], owners: [], is: new Set(), due: null }
  const tokens = text.match(/"[^"]*"|\S+/g) ?? []
  for (const raw of tokens) {
    const token = normalize(raw.replace(/^"|"$/g, ''))
    if (!token) continue
    const [key, value] = token.includes(':') ? token.split(/:(.*)/s) : [null, null]
    if (raw.startsWith('#') && token.length > 1) q.tags.push(token.slice(1))
    else if (raw.startsWith('@') && token.length > 1) q.people.push(token.slice(1))
    else if ((key === 'verantwortlich' || key === 'owner') && value) q.owners.push(value)
    else if ((key === 'ist' || key === 'is') && value && IS[value]) q.is.add(IS[value])
    else if ((key === 'fallig' || key === 'due') && value && DUE[value]) q.due = DUE[value]
    else q.words.push(token)
  }
  return q
}

export const isEmpty = (q: Query) => !q.words.length && !q.tags.length && !q.people.length && !q.owners.length && !q.is.size && !q.due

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
  if (!q.tags.every((t) => tags.some((x) => x.startsWith(t)))) return false
  if (q.people.length) {
    const names = [...node.people, ...node.owners, ...(node.task?.assignees ?? [])].map((id) => normalize(doc.people[id]?.name ?? ''))
    if (!q.people.every((p) => names.some((n) => n.startsWith(p) || n.split(/\s+/).some((part) => part.startsWith(p))))) return false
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
  if (q.due) {
    const due = task?.due
    if (!due || finished) return false
    if (q.due === 'overdue' && !(due < now)) return false
    if (q.due === 'today' && due !== now) return false
    if (q.due === 'week' && !(due >= now && due <= addDays(now, 7))) return false
  }
  return true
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
