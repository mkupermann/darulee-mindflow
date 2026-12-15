import type { Command } from './generated/Command'
import type { Edge } from './generated/Edge'
import type { Node } from './generated/Node'
import type { Sheet } from './generated/Sheet'
import { topmost } from './canvas/scene'
import type { Vec } from './canvas/viewport'

/** Copied branches: each with its root first, then its descendants in order. */
export interface Clip {
  branches: Node[][]
  /** Connections between copied topics. */
  edges: Edge[]
  /** The same content as an indented list, for other programs. */
  text: string
}

export interface OutlineItem {
  text: string
  depth: number
}

function branch(sheet: Sheet, root: string): Node[] {
  const out: Node[] = []
  const walk = (id: string) => {
    const n = sheet.nodes[id]
    if (!n) return
    out.push(n)
    n.children.forEach(walk)
  }
  walk(root)
  return out
}

/** The selected branches (topics inside another selected branch go with it). */
export function copyBranches(sheet: Sheet, ids: string[]): Clip | null {
  const branches = topmost(sheet, ids)
    .map((id) => branch(sheet, id))
    .filter((b) => b.length)
  if (!branches.length) return null
  const inside = new Set(branches.flat().map((n) => n.id))
  const edges = Object.values(sheet.edges).filter((e) => inside.has(e.source) && inside.has(e.target))
  const lines: string[] = []
  for (const b of branches) {
    const depth = new Map<string, number>()
    for (const n of b) {
      const d = n.id === b[0].id ? 0 : (depth.get(n.parent ?? '') ?? 0) + 1
      depth.set(n.id, d)
      lines.push(`${'\t'.repeat(d)}${n.text.replace(/\n/g, ' ')}`)
    }
  }
  return { branches, edges, text: lines.join('\n') }
}

/**
 * Commands that insert the copied branches below `parent` (or as free topics).
 * Every topic, connection, link and attachment entry gets a new id; what was
 * learned stays with the original.
 */
export function pasteBranches(
  sheet: Sheet,
  clip: Clip,
  parent: string | null,
  index: number,
  place: (root: Node, nth: number) => Vec,
  newId: () => string,
): { command: Command; roots: string[] } {
  const ids = new Map<string, string>()
  for (const n of clip.branches.flat()) ids.set(n.id, newId())
  const commands: Command[] = []
  const roots: string[] = []
  clip.branches.forEach((b, nth) => {
    const target = place(b[0], nth)
    const dx = target.x - b[0].position.x
    const dy = target.y - b[0].position.y
    const nodes: Node[] = b.map((n, i) => ({
      ...n,
      id: ids.get(n.id)!,
      parent: i === 0 ? parent : ids.get(n.parent ?? '') ?? null,
      children: n.children.map((c) => ids.get(c)!).filter(Boolean),
      position: { x: n.position.x + dx, y: n.position.y + dy },
      pinned: false,
      reviews: {},
      links: n.links.map((l) => ({ ...l, id: newId() })),
      attachments: n.attachments.map((a) => ({ ...a, id: newId() })),
    }))
    roots.push(nodes[0].id)
    // Connections go in with the last branch, when both ends exist.
    const edges = nth === clip.branches.length - 1 ? clip.edges.map((e) => ({ ...e, id: newId(), source: ids.get(e.source)!, target: ids.get(e.target)! })) : []
    commands.push({ type: 'insert_subtree', sheet: sheet.id, index: index + nth, nodes, edges })
  })
  return { command: commands.length === 1 ? commands[0] : { type: 'batch', commands }, roots }
}

const BULLET = /^(?:[-*+•–]\s+|\d+[.)]\s+|\[[ xX]\]\s+)/

/**
 * Reads pasted text as topics: one per line, nested by indentation. Markdown
 * headings and list markers are understood; list items belong to the heading above.
 */
export function parseOutline(text: string, limit = 2000): OutlineItem[] {
  const items: OutlineItem[] = []
  let headingDepth = -1
  // Indentation widths of the open list levels below the current heading.
  let indents: number[] = []
  for (const raw of text.replace(/\r/g, '').split('\n')) {
    if (!raw.trim() || items.length >= limit) continue
    const heading = /^\s{0,3}(#{1,6})\s+(.*)$/.exec(raw)
    if (heading) {
      headingDepth = heading[1].length - 1
      indents = []
      items.push({ text: heading[2].replace(/\s+#+\s*$/, '').trim(), depth: headingDepth })
      continue
    }
    const width = /^[ \t]*/.exec(raw)![0].replace(/\t/g, '    ').length
    while (indents.length && width < indents[indents.length - 1]) indents.pop()
    if (!indents.length || width > indents[indents.length - 1]) indents.push(width)
    let body = raw.trim()
    for (let m = BULLET.exec(body); m; m = BULLET.exec(body)) body = body.slice(m[0].length)
    if (body) items.push({ text: body, depth: headingDepth + indents.length })
  }
  // Depths must start at 0 and never skip a level.
  let previous = -1
  const base = Math.min(...items.map((i) => i.depth), Infinity)
  return items.map((i) => {
    const depth = Math.min(i.depth - base, previous + 1)
    previous = depth
    return { text: i.text, depth }
  })
}

/** Topics for an outline, as branches like copied ones (positions stacked from 0,0). */
export function outlineToClip(items: OutlineItem[], newId: () => string): Clip | null {
  if (!items.length) return null
  const blank = (id: string, parent: string | null, text: string, position: Vec): Node => ({
    id,
    parent,
    children: [],
    text,
    position,
    collapsed: false,
    pinned: false,
    kind: null,
    size: null,
    note_ref: null, ink: [], page: null, note_ink: [],
    study: false,
    cards: [],
    reviews: {},
    task: null,
    column_status: null,
    people: [],
    owners: [],
    links: [],
    attachments: [],
    spans: [],
    note: '',
    table: null,
    tags: [],
    properties: [],
    template: null,
    style: {},
  })
  const branches: Node[][] = []
  const path: Node[] = []
  items.forEach((item, row) => {
    path.length = item.depth
    const parent = path[item.depth - 1] ?? null
    const node = blank(newId(), parent?.id ?? null, item.text, { x: item.depth * 200, y: row * 44 })
    if (parent) parent.children.push(node.id)
    else branches.push([])
    branches[branches.length - 1].push(node)
    path.push(node)
  })
  return { branches, edges: [], text: items.map((i) => `${'\t'.repeat(i.depth)}${i.text}`).join('\n') }
}
