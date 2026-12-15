// The note folder as a tree: folders with their subfolders and the notes in
// them. Notes carry their folder in the name (`Projekte/Angebot`); folders
// without notes are reported by the core, so they show as well.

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
  /** Notes in this folder and all folders below it. */
  count: number
}

export type TreeRow =
  | { kind: 'folder'; name: string; path: string; depth: number; open: boolean; count: number }
  | { kind: 'note'; name: string; path: string; depth: number }

const byName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true }) || a.localeCompare(b)

/** The folders a note lies in, outermost first: `A/B/Note` → `A`, `A/B`. */
export function ancestors(name: string): string[] {
  const parts = name.split('/').slice(0, -1)
  return parts.map((_, i) => parts.slice(0, i + 1).join('/'))
}

/** Folders first, then notes, each in alphabetical order. `folders` adds the ones without notes. */
export function noteTree(notes: NoteInfo[], folders: string[] = []): Folder {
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
  const finish = (f: Folder): number => {
    f.folders.sort((a, b) => byName(a.name, b.name))
    f.notes.sort((a, b) => byName(leafName(a), leafName(b)))
    f.count = f.notes.length + f.folders.reduce((sum, sub) => sum + finish(sub), 0)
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
  return out
}
