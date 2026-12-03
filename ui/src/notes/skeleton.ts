// The start of a new Markdown note for a topic: its title as heading, the
// note the topic already had, and its branch as an outline.

import type { Sheet } from '../generated/Sheet'

/** Most outline lines taken from a branch, so a huge branch does not flood the note. */
export const MAX_LINES = 200

export function noteSkeleton(sheet: Pick<Sheet, 'nodes'>, node: string, options: { includeNote: boolean; depth?: number } = { includeNote: true }): string {
  const n = sheet.nodes[node]
  if (!n) return ''
  const title = n.text.split('\n')[0].trim() || '…'
  const parts = [`# ${title}`]
  if (options.includeNote && n.note.trim()) parts.push(n.note.trim())
  const lines: string[] = []
  const depth = options.depth ?? 3
  const walk = (id: string, level: number) => {
    for (const child of sheet.nodes[id]?.children ?? []) {
      if (lines.length >= MAX_LINES) return
      const c = sheet.nodes[child]
      if (!c) continue
      const text = c.text.replace(/\s+/g, ' ').trim()
      const box = c.task ? (c.task.status === 'done' ? '[x] ' : '[ ] ') : ''
      lines.push(`${'  '.repeat(level)}- ${box}${text}`)
      if (level + 1 < depth) walk(child, level + 1)
    }
  }
  walk(node, 0)
  if (lines.length) parts.push(lines.join('\n'))
  return `${parts.join('\n\n')}\n`
}

/** The folder for notes next to a saved map: `…/Plan – Notes` for `…/Plan.mindmap`. */
export function folderNextTo(mapPath: string, suffix: string): string {
  const cut = Math.max(mapPath.lastIndexOf('/'), mapPath.lastIndexOf('\\'))
  const sep = cut >= 0 ? mapPath[cut] : '/'
  const dir = cut >= 0 ? mapPath.slice(0, cut) : '.'
  const stem = mapPath.slice(cut + 1).replace(/\.mindmap$/i, '') || 'Map'
  return `${dir}${sep}${stem} – ${suffix}`
}

/** A name not used yet: the wanted one, else with 2, 3, … appended. */
export async function freeNoteName(base: string, exists: (name: string) => Promise<boolean>): Promise<string> {
  if (!(await exists(base))) return base
  for (let i = 2; i < 1000; i++) {
    const name = `${base} ${i}`
    if (!(await exists(name))) return name
  }
  return `${base} ${Date.now()}`
}
