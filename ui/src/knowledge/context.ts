import type { Command } from '../generated/Command'
import type { Document } from '../generated/Document'
import type { Sheet } from '../generated/Sheet'

/** What the knowledge panels need from the app. */
export interface KnowledgeCtx {
  doc: Document
  sheet: Sheet
  exec: (command: Command, mergeKey?: string) => unknown
  /** A change built from the newest document when it runs (safe for quick successive edits). */
  update: (build: (doc: Document) => Command | null) => unknown
  /** Shows a topic: switches sheet, selects and centres it. */
  goTo: (sheet: string, node: string) => void
  openUrl: (url: string) => void
  /** Makes the topic's note a file in the note folder. */
  linkNote?: (node: string) => void
  /** A note folder is open. */
  hasVault?: boolean
  /** Opens the person directory. */
  showPeople?: () => void
  /** Maps of the open project (relative paths), to link to. */
  projectMaps?: string[]
  /** Names of the notes in the note folder, to link to. */
  notes?: string[]
  /** Headings of a note, to link to one of its sections. */
  noteHeadings?: (name: string) => Promise<string[]>
}

/** Where a node lives, across all sheets. */
export function findNode(doc: Document, id: string) {
  for (const sheet of doc.sheets) {
    const node = sheet.nodes[id]
    if (node) return { sheet, node }
  }
  return null
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  return (parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : (parts[0] ?? '?').slice(0, 2)).toUpperCase()
}

/** Stable colour per person when none is set. */
export function personColor(id: string, color: string): string {
  if (/^#[0-9a-f]{6}/i.test(color)) return color.slice(0, 7)
  const palette = ['#e8590c', '#1c7ed6', '#2f9e44', '#ae3ec9', '#f08c00', '#0c8599', '#e03131', '#5f3dc4']
  let h = 0
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return palette[h % palette.length]
}

/**
 * Who is responsible for a topic: its own owners, otherwise those of the
 * nearest topic above that names some. `from` is that topic (null = own).
 */
export function responsibleFor(sheet: Sheet, id: string): { owners: string[]; from: string | null } {
  const own = sheet.nodes[id]?.owners ?? []
  if (own.length) return { owners: own, from: null }
  for (let p = sheet.nodes[id]?.parent ?? null; p; p = sheet.nodes[p]?.parent ?? null) {
    const owners = sheet.nodes[p]?.owners ?? []
    if (owners.length) return { owners, from: p }
  }
  return { owners: [], from: null }
}

/**
 * Removes a person and every reference to them, as one undo step.
 */
export function removePersonCommand(doc: Document, person: string): Command {
  const commands: Command[] = []
  for (const sheet of doc.sheets) {
    for (const node of Object.values(sheet.nodes)) {
      if (node.people.includes(person)) {
        commands.push({ type: 'set_node_people', sheet: sheet.id, node: node.id, people: node.people.filter((p) => p !== person) })
      }
      if (node.owners.includes(person)) {
        commands.push({ type: 'set_node_owners', sheet: sheet.id, node: node.id, owners: node.owners.filter((p) => p !== person) })
      }
      if (node.task?.assignees.includes(person)) {
        commands.push({
          type: 'set_task',
          sheet: sheet.id,
          node: node.id,
          task: { ...node.task, assignees: node.task.assignees.filter((p) => p !== person) },
        })
      }
    }
  }
  commands.push({ type: 'remove_person', person })
  return { type: 'batch', commands }
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

/** The node as it is in `doc` (for builders passed to `update`). */
export function nodeIn(doc: Document, sheet: string, node: string) {
  return doc.sheets.find((s) => s.id === sheet)?.nodes[node]
}
