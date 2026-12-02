import type { Node } from '../generated/Node'
import type { Sheet } from '../generated/Sheet'
import { FONT_FAMILY, wrapText, type MeasureFn } from './text'
import { unionRects, type Rect } from './viewport'

/** Visual metrics per tree level; the last entry applies to all deeper levels. */
export interface LevelStyle {
  fontSize: number
  fontWeight: number
  padX: number
  padY: number
  radius: number
  maxTextWidth: number
}

export const LEVELS: LevelStyle[] = [
  { fontSize: 20, fontWeight: 650, padX: 24, padY: 15, radius: 14, maxTextWidth: 320 },
  { fontSize: 16, fontWeight: 560, padX: 16, padY: 10, radius: 10, maxTextWidth: 280 },
  { fontSize: 14, fontWeight: 450, padX: 8, padY: 6, radius: 6, maxTextWidth: 240 },
]

export const LINE_HEIGHT = 1.35
export const MIN_TEXT_WIDTH = 24

/** Branch colours, chosen for contrast on light and dark backgrounds. */
export const BRANCH_COLORS = ['#e8590c', '#1c7ed6', '#2f9e44', '#ae3ec9', '#f08c00', '#0c8599', '#e03131', '#5f3dc4']
export const NEUTRAL_COLOR = '#868e96'

export type Badge =
  | { kind: 'task'; done: boolean; status: string }
  | { kind: 'priority'; value: number }
  | { kind: 'people'; count: number }
  | { kind: 'links'; count: number }
  | { kind: 'attachments'; count: number }

export interface SceneNode {
  id: string
  node: Node
  depth: number
  /** The sheet's first root is the central topic; other roots float freely. */
  isCentral: boolean
  color: string
  style: LevelStyle
  lines: string[]
  /** Width of the text block (without padding and badges). */
  textWidth: number
  prefix: Badge[]
  suffix: Badge[]
  /** Size in world units; `node.position` is the centre. */
  w: number
  h: number
  /** Number of nodes below this one. */
  descendants: number
  /** Hidden because an ancestor is collapsed. */
  hidden: boolean
}

export interface Scene {
  nodes: Map<string, SceneNode>
  /** Draw order: parents before children. */
  order: SceneNode[]
}

export const fontFor = (s: LevelStyle) => `${s.fontWeight} ${s.fontSize}px ${FONT_FAMILY}`
export const badgeSize = (s: LevelStyle) => Math.round(s.fontSize * 0.95)
export const BADGE_GAP = 6

export function levelStyle(depth: number, isCentral: boolean): LevelStyle {
  if (depth === 0 && !isCentral) return LEVELS[1]
  return LEVELS[Math.min(depth, LEVELS.length - 1)]
}

function badges(node: Node): { prefix: Badge[]; suffix: Badge[] } {
  const prefix: Badge[] = []
  const suffix: Badge[] = []
  if (node.task) {
    prefix.push({ kind: 'task', done: node.task.status === 'done', status: node.task.status })
    if (node.task.priority != null) prefix.push({ kind: 'priority', value: node.task.priority })
  }
  const people = new Set([...node.people, ...(node.task?.assignees ?? [])])
  if (people.size) suffix.push({ kind: 'people', count: people.size })
  if (node.links.length) suffix.push({ kind: 'links', count: node.links.length })
  if (node.attachments.length) suffix.push({ kind: 'attachments', count: node.attachments.length })
  return { prefix, suffix }
}

export function measureNode(node: Node, style: LevelStyle, measure: MeasureFn) {
  const font = fontFor(style)
  const lines = wrapText(node.text, font, style.maxTextWidth, measure)
  const textWidth = Math.max(MIN_TEXT_WIDTH, ...lines.map((l) => measure(l, font)))
  const { prefix, suffix } = badges(node)
  const badgeW = (n: number) => (n ? n * (badgeSize(style) + BADGE_GAP) : 0)
  const w = Math.ceil(style.padX * 2 + textWidth + badgeW(prefix.length) + badgeW(suffix.length))
  const textH = lines.length * style.fontSize * LINE_HEIGHT
  const h = Math.ceil(style.padY * 2 + Math.max(textH, badgeSize(style)))
  return { lines, textWidth, prefix, suffix, w, h }
}

/** Size a plain new topic with `text` would have at `depth`. */
export function estimateSize(text: string, depth: number, measure: MeasureFn) {
  const blank: Node = {
    id: '',
    parent: null,
    children: [],
    text,
    position: { x: 0, y: 0 },
    collapsed: false,
    task: null,
    people: [],
    links: [],
    attachments: [],
  }
  const { w, h } = measureNode(blank, levelStyle(depth, false), measure)
  return { w, h }
}

export function buildScene(sheet: Sheet, measure: MeasureFn): Scene {
  const nodes = new Map<string, SceneNode>()
  const order: SceneNode[] = []

  const visit = (id: string, depth: number, color: string, isCentral: boolean, hidden: boolean): number => {
    const node = sheet.nodes[id]
    if (!node) return 0
    const style = levelStyle(depth, isCentral)
    const scene: SceneNode = {
      id,
      node,
      depth,
      isCentral,
      color,
      style,
      hidden,
      descendants: 0,
      ...measureNode(node, style, measure),
    }
    nodes.set(id, scene)
    order.push(scene)
    let count = 0
    node.children.forEach((child, i) => {
      const childColor = depth === 0 && isCentral ? BRANCH_COLORS[i % BRANCH_COLORS.length] : color
      count += 1 + visit(child, depth + 1, childColor, false, hidden || node.collapsed)
    })
    scene.descendants = count
    return count
  }

  sheet.roots.forEach((root, i) => visit(root, 0, i === 0 ? BRANCH_COLORS[1] : NEUTRAL_COLOR, i === 0, false))
  return { nodes, order }
}

export function nodeRect(n: SceneNode): Rect {
  return { x: n.node.position.x - n.w / 2, y: n.node.position.y - n.h / 2, w: n.w, h: n.h }
}

/** Bounding box of all visible nodes, or null for an empty sheet. */
export function contentBounds(scene: Scene): Rect | null {
  return unionRects(scene.order.filter((n) => !n.hidden).map(nodeRect))
}

/** All ids in the subtrees of `ids`, including the ids themselves. */
export function withDescendants(sheet: Sheet, ids: Iterable<string>): Set<string> {
  const out = new Set<string>()
  const stack = [...ids]
  while (stack.length) {
    const id = stack.pop()!
    if (out.has(id) || !sheet.nodes[id]) continue
    out.add(id)
    stack.push(...sheet.nodes[id].children)
  }
  return out
}

/** Drops ids whose ancestor is also in the set, so subtrees are handled once. */
export function topmost(sheet: Sheet, ids: Iterable<string>): string[] {
  const set = new Set(ids)
  return [...set].filter((id) => {
    let p = sheet.nodes[id]?.parent ?? null
    while (p) {
      if (set.has(p)) return false
      p = sheet.nodes[p]?.parent ?? null
    }
    return true
  })
}
