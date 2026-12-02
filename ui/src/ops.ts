import type { Command } from './generated/Command'
import type { DocState } from './generated/DocState'
import type { LayoutKind } from './generated/LayoutKind'
import type { Node } from './generated/Node'
import type { Sheet } from './generated/Sheet'
import { topmost } from './canvas/scene'
import type { Vec } from './canvas/viewport'

/** Deletes the selected subtrees and edges. Edges inside deleted subtrees go with them. */
export function deleteSelection(sheet: Sheet, nodes: string[], edges: string[]): Command | null {
  const roots = topmost(sheet, nodes)
  const commands: Command[] = []
  // Edges first: removing a node also removes its edges, which would make a later RemoveEdge fail.
  const doomed = new Set<string>()
  const stack = [...roots]
  while (stack.length) {
    const id = stack.pop()!
    if (doomed.has(id) || !sheet.nodes[id]) continue
    doomed.add(id)
    stack.push(...sheet.nodes[id].children)
  }
  for (const id of edges) {
    const e = sheet.edges[id]
    if (e && !doomed.has(e.source) && !doomed.has(e.target)) {
      commands.push({ type: 'remove_edge', sheet: sheet.id, edge: id })
    }
  }
  for (const id of roots) commands.push({ type: 'remove_node', sheet: sheet.id, node: id })
  return commands.length ? { type: 'batch', commands } : null
}

/**
 * Moves nodes after a drag. With `reparent`, the dragged subtrees also become
 * the last children of the drop target.
 */
export function moveNodes(
  sheet: Sheet,
  moves: { node: string; position: Vec }[],
  reparent: { ids: string[]; parent: string } | null,
): Command {
  const commands: Command[] = []
  if (reparent) {
    let index = sheet.nodes[reparent.parent].children.length
    for (const id of reparent.ids) {
      if (sheet.nodes[id].parent === reparent.parent) continue
      commands.push({ type: 'reparent_node', sheet: sheet.id, node: id, parent: reparent.parent, index: index++ })
    }
  }
  commands.push({ type: 'move_nodes', sheet: sheet.id, moves })
  return commands.length === 1 ? commands[0] : { type: 'batch', commands }
}

/**
 * Local preview of an `add_node` command so the new topic and its editor
 * appear immediately. The core's answer replaces this document.
 */
export type AddNodeCommand = Extract<Command, { type: 'add_node' }>

export function previewAddNode(doc: DocState, cmd: AddNodeCommand): DocState {
  const sheets = doc.document.sheets.map((s) => {
    // Skip if already applied by the core, or if the parent is gone.
    if (s.id !== cmd.sheet || s.nodes[cmd.node] || (cmd.parent && !s.nodes[cmd.parent])) return s
    const node: Node = {
      id: cmd.node,
      parent: cmd.parent,
      children: [],
      text: cmd.text,
      position: cmd.position,
      collapsed: false,
      task: null,
      people: [],
      links: [],
      attachments: [],
      spans: [], note: '', tags: [],
      template: null,
      style: {},
    }
    const nodes = { ...s.nodes, [cmd.node]: node }
    let roots = s.roots
    if (cmd.parent) {
      const p = s.nodes[cmd.parent]
      const children = [...p.children]
      children.splice(Math.min(cmd.index, children.length), 0, cmd.node)
      nodes[cmd.parent] = { ...p, children }
    } else {
      roots = [...roots]
      roots.splice(Math.min(cmd.index, roots.length), 0, cmd.node)
    }
    return { ...s, nodes, roots }
  })
  return { ...doc, document: { ...doc.document, sheets } }
}

/** Lays all pending previews over a document from the core, in creation order. */
export function withPreviews(doc: DocState, pending: Iterable<AddNodeCommand>): DocState {
  let out = doc
  for (const cmd of pending) out = previewAddNode(out, cmd)
  return out
}

/** Index a new sibling gets when inserted right after `id`. */
export function indexAfter(sheet: Sheet, id: string): { parent: string | null; index: number } {
  const parent = sheet.nodes[id].parent
  const siblings = parent ? sheet.nodes[parent].children : sheet.roots
  return { parent, index: siblings.indexOf(id) + 1 }
}

/** Node to select after deleting `ids`: the parent of the first, or its nearest remaining sibling. */
export function selectionAfterDelete(sheet: Sheet, ids: string[]): string | null {
  const first = topmost(sheet, ids)[0]
  if (!first) return null
  const node = sheet.nodes[first]
  if (node.parent && !ids.includes(node.parent)) return node.parent
  const siblings = sheet.roots.filter((r) => !ids.includes(r))
  return siblings[0] ?? null
}

/**
 * Position of a node in the order an arrangement shows siblings, so a drop
 * position can be turned into a sibling index.
 */
function orderKey(layout: LayoutKind, parent: Vec, root: Vec, p: Vec, depth: number): number {
  switch (layout) {
    case 'tree_down':
    case 'org_chart':
      return p.x
    case 'radial': {
      // Clockwise from 12 o'clock, like the layout engine.
      const a = Math.atan2(p.y - parent.y, p.x - parent.x) + Math.PI / 2
      return a < 0 ? a + 2 * Math.PI : a
    }
    case 'mindmap':
      // Right side top to bottom first, then the left side.
      return depth === 1 ? (p.x >= parent.x ? p.y : 1e12 + p.y) : p.y
    case 'fishbone':
      return depth === 1 ? -p.x : -Math.abs(p.y - root.y)
    case 'timeline':
      return depth === 1 ? p.x : Math.abs(p.y - root.y)
    default:
      return p.y
  }
}

/**
 * In automatic arrangements dragging a topic among its siblings changes its
 * order. Returns the command, or null if the order stays the same.
 */
export function reorder(sheet: Sheet, layout: LayoutKind, id: string, dropped: Vec): Command | null {
  const node = sheet.nodes[id]
  const parentId = node?.parent
  if (!parentId) return null
  const parent = sheet.nodes[parentId]
  let depth = 1
  let root = parent
  while (root.parent) {
    root = sheet.nodes[root.parent]
    depth++
  }
  const key = (p: Vec) => orderKey(layout, parent.position, root.position, p, depth)
  const others = parent.children.filter((c) => c !== id)
  const index = others.filter((c) => key(sheet.nodes[c].position) < key(dropped)).length
  if (index === parent.children.indexOf(id)) return null
  return { type: 'reparent_node', sheet: sheet.id, node: id, parent: parentId, index }
}

/** Reparenting without positions, for automatic arrangements. */
export function reparentOnly(sheet: Sheet, ids: string[], parent: string): Command | null {
  let index = sheet.nodes[parent].children.length
  const commands: Command[] = ids
    .filter((id) => sheet.nodes[id].parent !== parent)
    .map((id) => ({ type: 'reparent_node', sheet: sheet.id, node: id, parent, index: index++ }))
  return commands.length ? { type: 'batch', commands } : null
}

// ---- outline editing ---------------------------------------------------------

function siblingsOf(sheet: Sheet, id: string): string[] {
  const parent = sheet.nodes[id]?.parent
  return parent ? sheet.nodes[parent].children : sheet.roots
}

/** Tab in the outline: becomes the last child of the previous sibling. */
export function indent(sheet: Sheet, id: string): Command | null {
  const siblings = siblingsOf(sheet, id)
  const i = siblings.indexOf(id)
  if (i <= 0) return null
  const target = siblings[i - 1]
  return { type: 'reparent_node', sheet: sheet.id, node: id, parent: target, index: sheet.nodes[target].children.length }
}

/** Shift+Tab: moves up one level, right after its former parent. */
export function outdent(sheet: Sheet, id: string): Command | null {
  const parent = sheet.nodes[id]?.parent
  if (!parent) return null
  const grand = sheet.nodes[parent].parent
  const siblings = grand ? sheet.nodes[grand].children : sheet.roots
  return { type: 'reparent_node', sheet: sheet.id, node: id, parent: grand, index: siblings.indexOf(parent) + 1 }
}

/** Alt+Shift+Up/Down: swaps with the neighbouring sibling. */
export function moveAmongSiblings(sheet: Sheet, id: string, delta: -1 | 1): Command | null {
  const siblings = siblingsOf(sheet, id)
  const i = siblings.indexOf(id)
  const j = i + delta
  if (i < 0 || j < 0 || j >= siblings.length) return null
  return { type: 'reparent_node', sheet: sheet.id, node: id, parent: sheet.nodes[id].parent, index: j }
}

/** Visible rows of the outline in reading order (collapsed subtrees skipped). */
export function outlineRows(sheet: Sheet): { id: string; depth: number }[] {
  const out: { id: string; depth: number }[] = []
  const walk = (id: string, depth: number) => {
    const n = sheet.nodes[id]
    if (!n) return
    out.push({ id, depth })
    if (!n.collapsed) n.children.forEach((c) => walk(c, depth + 1))
  }
  sheet.roots.forEach((r) => walk(r, 0))
  return out
}
