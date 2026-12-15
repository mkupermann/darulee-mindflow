import type { NoteTask } from '../generated/NoteTask'
import type { NoteTaskFields } from '../generated/NoteTaskFields'
import { api, assetUrl } from '../api'
import type { FileInfo } from '../generated/FileInfo'
import type { Backlink } from '../generated/Backlink'
import type { NoteHit } from '../generated/NoteHit'
import type { NoteInfo } from '../generated/NoteInfo'

export interface VaultListing {
  path: string | null
  notes: NoteInfo[]
  /** Every folder below the note folder, also empty ones; missing from older cores. */
  folders?: string[]
  /** Files that are no notes but can be shown; missing from older cores. */
  files?: FileInfo[]
}

/** URL under which the web view can load a file of the note folder. */
export const vaultFileUrl = (name: string) => assetUrl(`vault/${name.split('/').map(encodeURIComponent).join('/')}`)

export interface NoteContent {
  /** The resolved name (a link may use the short name). */
  name: string
  content: string
  exists: boolean
  backlinks: Backlink[]
  links: { target: string; note: string | null }[]
}

const call = <T>(method: string, params: unknown = null) => api.call<T>(method, params)

export const vault = {
  open: (path: string) => call<VaultListing>('vault_open', { path }),
  close: () => call<VaultListing>('vault_close'),
  list: () => call<VaultListing>('vault_list'),
  read: (name: string) => call<NoteContent>('vault_read', { name }),
  write: (name: string, content: string) => call<null>('vault_write', { name, content }),
  create: (name: string, content: string) => call<null>('vault_create', { name, content }),
  remove: (name: string) => call<null>('vault_delete', { name }),
  search: (query: string) => call<NoteHit[]>('vault_search', { query }),
  /** The checkbox lines of all notes, as tasks. */
  tasks: () => call<NoteTask[]>('vault_tasks'),
  /** Rewrites the line of a task; fails when the note changed since the task was read. */
  /** Adds an open subtask below a task in a note. */
  addSubtask: (task: NoteTask, text: string) => call<NoteTask>('vault_task_add', { name: task.note, line: task.line, raw: task.raw, text }),
  /** What is typed for a new task, read like the line of a note (`+project @person !2 #tag`). */
  parseTask: (text: string) => call<NoteTaskFields>('vault_task_parse', { text }),
  /** A new task at the end of a note; the note is made when it does not exist. */
  newTask: (note: string, fields: NoteTaskFields) => call<NoteTask>('vault_task_new', { name: note, task: fields }),
  removeTask: (task: NoteTask) => call<null>('vault_task_remove', { name: task.note, line: task.line, raw: task.raw }),
  setTask: (task: NoteTask, fields: NoteTaskFields) => call<NoteTask>('vault_task_set', { name: task.note, line: task.line, raw: task.raw, task: fields }),
  createFolder: (name: string) => call<VaultListing>('vault_folder_create', { name }),
  /** What deleting a folder would remove: notes and other files, hidden ones included. */
  folderInfo: (name: string) => call<{ notes: number; files: number }>('vault_folder_info', { name }),
  deleteFolder: (name: string) => call<VaultListing>('vault_folder_delete', { name }),
  /** The handwriting picture of a note (`<name>.ink.svg`), or null. */
  readInk: async (name: string) => (await call<{ svg: string | null }>('vault_ink_read', { name })).svg,
  writeInk: (name: string, svg: string) => call<null>('vault_ink_write', { name, content: svg }),
}

/** `1536` → `1.5 KB`, in steps of 1024. */
export function fileSize(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
  }
  return `${unit === 0 || value >= 100 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`
}

export const VAULT_KEY = 'vault.path'

/** Last part of a note name: `Projekte/Angebot` → `Angebot`. */
export const leafName = (name: string) => name.slice(name.lastIndexOf('/') + 1)

/** A topic text as a note name: characters that cannot be in a file or link are dropped. */
export function noteNameFor(text: string): string {
  const s = [...text]
    .map((c) => (c < ' ' || '[]|#^:/\\'.includes(c) ? ' ' : c))
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 80)
    .trim()
  return s || 'Notiz'
}

/** Name of the daily note for a date: `Tagesnotizen/2026-12-02`. */
export function dailyName(date: Date, folder: string): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${folder}/${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`
}

/**
 * The link being typed at the caret: the text after an unclosed `[[`, or null.
 * Returns where the name starts, to replace it with the chosen note.
 */
export function linkAtCaret(text: string, caret: number): { start: number; query: string } | null {
  const before = text.slice(0, caret)
  const open = before.lastIndexOf('[[')
  if (open < 0) return null
  const query = before.slice(open + 2)
  if (query.includes(']]') || query.includes('\n') || query.includes('|')) return null
  return { start: open + 2, query }
}

/** Notes matching what was typed: names starting with it first, then containing it. */
export function suggest(notes: NoteInfo[], query: string, limit = 8): string[] {
  const q = query.trim().toLowerCase()
  const names = notes.map((n) => n.name)
  if (!q) return names.slice(0, limit)
  const starts = names.filter((n) => leafName(n).toLowerCase().startsWith(q) || n.toLowerCase().startsWith(q))
  const contains = names.filter((n) => !starts.includes(n) && n.toLowerCase().includes(q))
  return [...starts, ...contains].slice(0, limit)
}
