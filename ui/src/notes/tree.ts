// The note folder as a tree: folders with their subfolders and the notes in
// them. Notes carry their folder in the name (`Projekte/Angebot`); folders
// without notes are reported by the core, so they show as well. Files that
// can be shown (text, PDF, pictures, video, sound) come after the notes.

import type { FileInfo } from '../generated/FileInfo'
import type { NoteInfo } from '../generated/NoteInfo'
import { leafName } from './vault'

export interface Folder {
  /** Last part of the path, as shown. */
  name: string
  /** Path from the root with `/`; empty for the root. */
  path: string
  folders: Folder[]
  /** Full names of the notes directly in this folder. */
  notes: string[]
  /** The files directly in this folder that can be shown; left out when there are none. */
  files?: FileInfo[]
  /** Notes and files in this folder and all folders below it. */
  count: number
}

export type TreeRow =
  | { kind: 'folder'; name: string; path: string; depth: number; open: boolean; count: number }
  | { kind: 'note'; name: string; path: string; depth: number }
  | { kind: 'file'; name: string; path: string; depth: number; fileKind: string }

const byName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true }) || a.localeCompare(b)

/** The folders a note lies in, outermost first: `A/B/Note` → `A`, `A/B`. */
export function ancestors(name: string): string[] {
  const parts = name.split('/').slice(0, -1)
  return parts.map((_, i) => parts.slice(0, i + 1).join('/'))
}

/** The folder something lies in: `A/B/Note` → `A/B`; empty for the root. */
export const parentOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf('/')))

/** The name of a note or folder once it is moved into `folder` (empty for the root). */
export const movedName = (path: string, folder: string) => (folder ? `${folder}/${leafName(path)}` : leafName(path))

/** Whether a note or folder may be moved into `folder`: not where it is, a folder not into itself. */
export function canMove(kind: 'note' | 'folder', path: string, folder: string): boolean {
  const [from, to] = [path.toLowerCase(), folder.toLowerCase()]
  if (parentOf(from) === to) return false
  return kind === 'note' || (to !== from && !to.startsWith(`${from}/`))
}

/** `base`, or `base 2`, `base 3` … when names like it are taken (case ignored). */
export function freeName(base: string, taken: string[]): string {
  const used = new Set(taken.map((n) => n.toLowerCase()))
  let name = base
  for (let i = 2; used.has(name.toLowerCase()); i++) name = `${base} ${i}`
  return name
}

/** The new name of something below the folder `from` once that is renamed to `to`; null when it lies elsewhere. */
export function inMovedFolder(path: string, from: string, to: string): string | null {
  return path.toLowerCase().startsWith(`${from.toLowerCase()}/`) ? `${to}${path.slice(from.length)}` : null
}

/** Folders first, then notes, then files, each in alphabetical order. `folders` adds the ones without notes. */
export function noteTree(notes: NoteInfo[], folders: string[] = [], files: FileInfo[] = []): Folder {
  const root: Folder = { name: '', path: '', folders: [], notes: [], count: 0 }
  // One folder whatever the case its name is written in (as the file system sees it).
  const known = new Map<string, Folder>([['', root]])
  const folder = (path: string): Folder => {
    const key = path.toLowerCase()
    const found = known.get(key)
    if (found) return found
    const cut = path.lastIndexOf('/')
    const made: Folder = { name: path.slice(cut + 1), path, folders: [], notes: [], count: 0 }
    known.set(key, made)
    folder(cut < 0 ? '' : path.slice(0, cut)).folders.push(made)
    return made
  }
  for (const path of folders) if (path) folder(path)
  for (const n of notes) {
    const cut = n.name.lastIndexOf('/')
    folder(cut < 0 ? '' : n.name.slice(0, cut)).notes.push(n.name)
  }
  for (const file of files) (folder(parentOf(file.name)).files ??= []).push(file)
  const finish = (f: Folder): number => {
    f.folders.sort((a, b) => byName(a.name, b.name))
    f.notes.sort((a, b) => byName(leafName(a), leafName(b)))
    f.files?.sort((a, b) => byName(leafName(a.name), leafName(b.name)))
    f.count = f.notes.length + (f.files?.length ?? 0) + f.folders.reduce((sum, sub) => sum + finish(sub), 0)
    return f.count
  }
  finish(root)
  return root
}

/** The rows to draw from top to bottom; what lies in a closed folder is left out. */
export function visibleRows(tree: Folder, closed: ReadonlySet<string>, depth = 0, out: TreeRow[] = []): TreeRow[] {
  for (const f of tree.folders) {
    const open = !closed.has(f.path)
    out.push({ kind: 'folder', name: f.name, path: f.path, depth, open, count: f.count })
    if (open) visibleRows(f, closed, depth + 1, out)
  }
  for (const name of tree.notes) out.push({ kind: 'note', name: leafName(name), path: name, depth })
  for (const file of tree.files ?? []) out.push({ kind: 'file', name: leafName(file.name), path: file.name, depth, fileKind: file.kind })
  return out
}
