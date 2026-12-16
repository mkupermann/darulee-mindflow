import type { Node } from '../generated/Node'
import type { NodeSize } from '../generated/NodeSize'
import type { ResolvedSheet } from '../generated/ResolvedSheet'
import type { Role } from '../generated/Role'
import type { Sheet } from '../generated/Sheet'
import type { Style } from '../generated/Style'
import { cssFont } from './fonts'
import { layoutText, type BaseText, type TextLayout } from './richtext'
import { thumbSize } from '../media/attach'
import { outerSize } from './shapes'
import type { MeasureFn } from './text'
import { subtasks } from '../knowledge/tasks'
import { unionRects, type Rect } from './viewport'
import { strokeBounds } from '../draw/strokes'
import { visibleStrokes } from '../draw/layers'
import type { Stroke } from '../generated/Stroke'

/** A resolved style: the core guarantees every property is set. */
export type Full = Required<Style>

/** Used only for topics the core has not resolved yet (local previews). */
export const FALLBACK_STYLE: Full = {
  shape: 'underline',
  min_width: 24,
  max_text_width: 240,
  margin: 12,
  label_position: 'inside',
  border_color: '#868e96ff',
  border_width: 2,
  border_dash: 'solid',
  border_radius: 6,
  border_double: false,
  shadow: false,
  shadow_color: '#0000002e',
  shadow_blur: 8,
  shadow_offset_x: 0,
  shadow_offset_y: 3,
  glow: false,
  glow_color: '#86868699',
  glow_blur: 10,
  fill: { type: 'none' },
  fill_opacity: 1,
  padding_x: 8,
  padding_y: 6,
  icon: '',
  font_family: 'Inter',
  font_size: 14,
  font_weight: 450,
  italic: false,
  underline: false,
  strike: false,
  text_color: '#1d2025ff',
  text_align: 'left',
  line_height: 1.35,
  text_background: '#00000000',
  text_outline_color: '#ffffffff',
  text_outline_width: 0,
  line_color: '#868e96ff',
  line_width: 2,
  line_dash: 'solid',
  line_shape: 'curved',
  line_taper: false,
  arrow_start: 'none',
  arrow_end: 'none',
  arrow_size: 8,
  line_jumps: false,
  grid: 'dots',
  grid_color: '#d3d3cdff',
  grid_spacing: 24,
  snap_to_grid: false,
}

export type Badge =
  | { kind: 'task'; done: boolean; status: string }
  /** Share of the direct subtasks that are done. */
  | { kind: 'subtasks'; done: number; total: number }
  | { kind: 'priority'; value: number }
  | { kind: 'owners'; count: number }
  | { kind: 'people'; count: number }
  | { kind: 'links'; count: number }
  | { kind: 'attachments'; count: number }
  | { kind: 'note'; preview: string }
  | { kind: 'tags'; count: number }
  /** On a board column: how many cards it holds. */
  | { kind: 'cards'; count: number }

export interface SceneNode {
  id: string
  node: Node
  role: Role
  depth: number
  isCentral: boolean
  /** Concrete branch colour (`#rrggbbaa`). */
  color: string
  style: Full
  text: TextLayout
  lineHeight: number
  prefix: Badge[]
  suffix: Badge[]
  badgeSize: number
  iconWidth: number
  /** Size of the content block (padding, badges, text) in world units. */
  content: { w: number; h: number }
  /** Shape size in world units; `node.position` is its centre. */
  w: number
  h: number
  /** Vertical shift of the content inside the shape. */
  dy: number
  /** Text box outside the shape (label position other than inside), relative to the shape's top-left. */
  label: Rect | null
  /** First image attachment, shown above the text. */
  image: { asset: string; w: number; h: number } | null
  /** The node's table, shown below the text. */
  table: TableLayout | null
  descendants: number
  hidden: boolean
}

export interface Scene {
  nodes: Map<string, SceneNode>
  /** Draw order: parents before children. */
  order: SceneNode[]
  sheetStyle: Full
  /** Freehand strokes on the layers that are shown; they count as content. */
  strokes: Stroke[]
}

export const BADGE_GAP = 6
export const IMAGE_GAP = 8

export function baseText(style: Full): BaseText {
  return {
    family: style.font_family,
    size: style.font_size,
    weight: style.font_weight,
    italic: style.italic,
    underline: style.underline,
    strike: style.strike,
    color: style.text_color,
  }
}

function badges(node: Node, sub: { done: number; total: number } | null = null, cards: number | null = null): { prefix: Badge[]; suffix: Badge[] } {
  const prefix: Badge[] = []
  const suffix: Badge[] = []
  if (node.task) {
    prefix.push({ kind: 'task', done: node.task.status === 'done', status: node.task.status })
    if (sub) prefix.push({ kind: 'subtasks', ...sub })
    if (node.task.priority != null) prefix.push({ kind: 'priority', value: node.task.priority })
  }
  // Who is responsible is shown apart from who is merely involved.
  if (node.owners.length) suffix.push({ kind: 'owners', count: node.owners.length })
  const people = new Set([...node.people, ...(node.task?.assignees ?? [])].filter((id) => !node.owners.includes(id)))
  if (people.size) suffix.push({ kind: 'people', count: people.size })
  if (node.links.length) suffix.push({ kind: 'links', count: node.links.length })
  if (node.attachments.length) suffix.push({ kind: 'attachments', count: node.attachments.length })
  if (node.note.trim() || node.note_ref || node.note_ink.length) suffix.push({ kind: 'note', preview: node.note.trim().slice(0, 280) || (node.note_ref ? `[[${node.note_ref}]]` : '✍') })
  if (node.tags.length) suffix.push({ kind: 'tags', count: node.tags.length })
  if (cards != null) suffix.push({ kind: 'cards', count: cards })
  return { prefix, suffix }
}

const MIN_TEXT_WIDTH = 24

/** Pools and lanes: the title runs bottom-up in a band on the left. */
export function isBanded(kind: string | null | undefined): boolean {
  return kind === 'bpmn.pool' || kind === 'bpmn.lane'
}

/** Containers whose title sits inside at the top left. */
export function isTitledContainer(kind: string | null | undefined): boolean {
  return kind === 'bpmn.subprocess_expanded' || kind === 'archimate.Grouping'
}

/** Elements that are drawn behind others and take what lies on them along. */
export function isContainer(kind: string | null | undefined): boolean {
  return isBanded(kind) || isTitledContainer(kind)
}

/** Width of the title band of pools and lanes. */
export const BAND = 30

/**
 * A fixed-size element whose longest word is slightly too wide gets a slightly
 * smaller type (down to 80 %), so "Benutzeraufgabe" is not torn apart in a task box.
 */
export function fitStyle(node: Node, style: Full, measure: MeasureFn): Full {
  if (node.kind === STICKY && node.size) return fitSticky(node, style, measure)
  if (!node.size || style.label_position !== 'inside' || isBanded(node.kind)) return style
  const room = Math.max(MIN_TEXT_WIDTH, node.size.x - 2 * style.padding_x)
  const font = cssFont(style.font_family, style.font_size, style.font_weight, style.italic)
  const longest = Math.max(0, ...node.text.split(/\s+/).map((word) => measure(word, font)))
  if (longest <= room || longest * 0.8 > room) return style
  return { ...style, font_size: Math.floor(((style.font_size * room) / longest) * 10) / 10 }
}

/** A table laid out: column widths, row height and the cells as they are drawn. */
export interface TableLayout {
  header: boolean
  columns: number[]
  rowH: number
  w: number
  h: number
  fontSize: number
  /** Cell texts as lines: wrapped at the column's width, at most TABLE_MAX_LINES per cell. */
  rows: string[][][]
  /** Top and height of each row; rows grow with the longest cell. */
  tops: number[]
  heights: number[]
  /** Distance between the lines of a wrapped cell. */
  lineH: number
}

const TABLE_CELL_PAD = 8
const TABLE_MAX_COLUMN = 240
const TABLE_MIN_COLUMN = 36
/** Most lines one table cell shows. */
const TABLE_MAX_LINES = 12

/** Columns as wide as their longest cell (up to a limit); cells are single lines. */
export function layoutTable(table: NonNullable<Node['table']>, style: Full, measure: MeasureFn): TableLayout {
  const fontSize = Math.max(9, Math.round(style.font_size * 0.86 * 10) / 10)
  const font = (bold: boolean) => cssFont(style.font_family, fontSize, bold ? 650 : 400, false)
  const count = table.rows[0]?.length ?? 0
  const room = TABLE_MAX_COLUMN - 2 * TABLE_CELL_PAD
  /** A cell's text as lines no wider than the room: words wrap, a word too long for a line is cut, too many lines end in an ellipsis. */
  const wrap = (text: string, bold: boolean): string[] => {
    const f = font(bold)
    const lines: string[] = []
    for (const para of text.split(/\n/)) {
      let line = ''
      for (const word of para.split(/\s+/).filter(Boolean)) {
        const next = line ? `${line} ${word}` : word
        if (measure(next, f) <= room) {
          line = next
          continue
        }
        if (line) lines.push(line)
        let w = word
        while (measure(w, f) > room && w.length > 1) {
          let k = w.length - 1
          while (k > 1 && measure(w.slice(0, k), f) > room) k--
          lines.push(w.slice(0, k))
          w = w.slice(k)
        }
        line = w
      }
      lines.push(line)
    }
    while (lines.length > 1 && lines[lines.length - 1] === '') lines.pop()
    if (lines.length > TABLE_MAX_LINES) {
      const kept = lines.slice(0, TABLE_MAX_LINES)
      let last = kept[TABLE_MAX_LINES - 1]
      while (last.length > 1 && measure(`${last}…`, f) > room) last = last.slice(0, -1)
      kept[TABLE_MAX_LINES - 1] = `${last.trimEnd()}…`
      return kept
    }
    return lines
  }
  const rows = table.rows.map((r, i) => r.map((c) => wrap(c, table.header && i === 0)))
  const columns = Array.from({ length: count }, (_, c) =>
    Math.ceil(Math.max(TABLE_MIN_COLUMN, ...rows.map((r, i) => Math.max(0, ...(r[c] ?? ['']).map((l) => measure(l, font(table.header && i === 0)))) + 2 * TABLE_CELL_PAD))),
  )
  const rowH = Math.ceil(fontSize * 1.9)
  const lineH = Math.round(fontSize * 1.3 * 10) / 10
  const heights = rows.map((r) => Math.max(rowH, Math.ceil(Math.max(1, ...r.map((cell) => cell.length)) * lineH + (rowH - lineH))))
  const tops: number[] = []
  let y = 0
  for (const h of heights) {
    tops.push(y)
    y += h
  }
  return { header: table.header, columns, rowH, w: columns.reduce((a, b) => a + b, 0), h: y, fontSize, rows, tops, heights, lineH }
}

export function measureNode(node: Node, style: Full, measure: MeasureFn, sub: { done: number; total: number } | null = null, cards: number | null = null) {
  // A table sets the size of its node; a fixed size would cut it off.
  const table = node.table ? layoutTable(node.table, style, measure) : null
  const fixed = table ? null : (node.size ?? null)
  const banded = isBanded(node.kind)
  // Text of a fixed-size element wraps inside it; a pool's title runs along its side.
  const wrapAt = fixed && style.label_position === 'inside' ? Math.max(MIN_TEXT_WIDTH, (banded ? fixed.y : fixed.x) - 2 * style.padding_x) : style.max_text_width
  const text = layoutText(node.text, node.spans ?? [], baseText(style), wrapAt, measure)
  const lineHeight = style.font_size * style.line_height
  const textW = Math.max(MIN_TEXT_WIDTH, text.width)
  const textH = Math.max(1, text.lines.length) * lineHeight
  const { prefix, suffix } = badges(node, sub, cards)
  const badgeSize = Math.round(style.font_size * 0.95)
  const iconWidth = style.icon ? measure(style.icon, cssFont(style.font_family, style.font_size, 400, false)) + BADGE_GAP : 0
  const badgeW = (n: number) => (n ? n * (badgeSize + BADGE_GAP) : 0)
  const picture = node.attachments.find((a) => a.kind === 'image')
  let image = picture ? { asset: picture.asset, ...thumbSize(picture.width, picture.height) } : null
  if (image && fixed && style.label_position === 'inside') {
    // In a topic sized by hand the picture takes the room the title leaves, keeping its proportions.
    const room = { w: fixed.x - 2 * style.padding_x, h: fixed.y - 2 * style.padding_y - Math.max(textH, badgeSize) - IMAGE_GAP }
    const k = Math.max(0, Math.min(room.w / image.w, room.h / image.h))
    image = { asset: image.asset, w: Math.max(1, Math.floor(image.w * k)), h: Math.max(1, Math.floor(image.h * k)) }
  }
  const content = {
    w: Math.ceil(Math.max(style.padding_x * 2 + iconWidth + textW + badgeW(prefix.length) + badgeW(suffix.length), image ? image.w + 2 * style.padding_x : 0, table ? table.w + 2 * style.padding_x : 0)),
    h: Math.ceil(style.padding_y * 2 + Math.max(textH, badgeSize) + (image ? image.h + IMAGE_GAP : 0) + (table ? table.h + IMAGE_GAP : 0)),
  }

  let shape = outerSize(style.shape, content.w, content.h)
  let label: Rect | null = null
  if (style.label_position !== 'inside') {
    // The shape becomes a compact marker; the text sits next to it.
    const side = Math.max(style.min_width, style.font_size * 2.4)
    shape = { w: side, h: side, dy: 0 }
    const gap = 6
    const lw = content.w
    const lh = content.h
    const pos = {
      above: { x: (side - lw) / 2, y: -lh - gap },
      below: { x: (side - lw) / 2, y: side + gap },
      left: { x: -lw - gap, y: (side - lh) / 2 },
      right: { x: side + gap, y: (side - lh) / 2 },
    }[style.label_position]
    label = { ...pos, w: lw, h: lh }
  }
  if (fixed) {
    // Diagram elements keep their size; the text adapts.
    const gap = 6
    const { w: lw, h: lh } = content
    if (isTitledContainer(node.kind) || node.page) {
      // A container's or a page's title sits in its top-left corner.
      label = { x: 4, y: 2, w: lw, h: lh }
    } else if (style.label_position !== 'inside') {
      const pos = {
        above: { x: (fixed.x - lw) / 2, y: -lh - gap },
        below: { x: (fixed.x - lw) / 2, y: fixed.y + gap },
        left: { x: -lw - gap, y: (fixed.y - lh) / 2 },
        right: { x: fixed.x + gap, y: (fixed.y - lh) / 2 },
      }[style.label_position]
      label = { ...pos, w: lw, h: lh }
    }
    // The size set is the least size: an element whose text sits inside grows
    // in height until the text with its padding fits and no line lies over
    // the element's symbol.
    let h = fixed.y
    if (!label && !image) {
      h = Math.max(h, Math.ceil(textH + 2 * style.padding_y))
      const symbol = symbolBox(node.kind, style.shape, fixed.x, h)
      if (symbol) {
        const top = (h - textH) / 2
        const hits = text.lines.some((line, i) => {
          const y0 = top + i * lineHeight
          const left = style.text_align === 'left' ? style.padding_x : style.text_align === 'right' ? fixed.x - style.padding_x - line.width : (fixed.x - line.width) / 2
          return y0 < symbol.y + symbol.h && y0 + lineHeight > symbol.y && left < symbol.x + symbol.w && left + line.width > symbol.x
        })
        // The text starts below the symbol; the room is kept on both sides so it stays in the middle.
        if (hits) h = Math.max(h, Math.ceil(textH + 2 * (symbol.y + symbol.h + 2)))
      }
    }
    return { text, lineHeight, prefix, suffix, badgeSize, iconWidth, content, w: fixed.x, h, dy: 0, label, image, table }
  }
  // Handwriting lies around the centre; the topic grows until it all fits inside.
  const ink = inkReach(node)
  const w = Math.ceil(Math.max(shape.w, style.min_width, ink ? 2 * ink.x + 2 * style.padding_x : 0))
  const h = Math.ceil(Math.max(shape.h, ink ? 2 * ink.y + 2 * style.padding_y : 0))
  return { text, lineHeight, prefix, suffix, badgeSize, iconWidth, content, w, h, dy: shape.dy, label, image, table }
}

/** Topics whose size can be set by hand: diagram elements, and topics that carry a picture or a file. A table sizes its topic itself. */
export function resizable(node: Node): boolean {
  return !node.table && (!!node.size || node.attachments.length > 0)
}

/** Smallest size a topic can be given by hand. */
export const MIN_SIZE = { x: 48, y: 32 }

/** Size a plain new topic with `text` would have with `style`. */
export function estimateSize(text: string, style: Full, measure: MeasureFn) {
  const blank: Node = {
    id: '',
    parent: null,
    children: [],
    text,
    position: { x: 0, y: 0 },
    collapsed: false, pinned: false, kind: null, size: null, note_ref: null, ink: [], page: null, note_ink: [], study: false, cards: [], reviews: {},
    task: null, column_status: null,
    people: [], owners: [],
    links: [],
    attachments: [],
    spans: [], note: '', table: null, tags: [], properties: [],
    template: null,
    style: {},
  }
  const { w, h } = measureNode(blank, style, measure)
  return { w, h }
}

export function buildScene(sheet: Sheet, resolved: ResolvedSheet | undefined, measure: MeasureFn): Scene {
  const nodes = new Map<string, SceneNode>()
  const order: SceneNode[] = []
  const sheetStyle = (resolved?.sheet as Full | undefined) ?? FALLBACK_STYLE

  // Topics shown before the core resolved them borrow a neighbour's look.
  const guess = (node: Node): { style: Full; color: string; role: Role } => {
    const parent = node.parent ? resolved?.nodes[node.parent] : undefined
    const siblings = node.parent ? sheet.nodes[node.parent]?.children ?? [] : sheet.roots
    const sibling = siblings.map((s) => resolved?.nodes[s]).find(Boolean)
    if (sibling) return { style: sibling.style as Full, color: sibling.branch_color, role: sibling.role }
    if (parent && parent.role !== 'central') return { style: parent.style as Full, color: parent.branch_color, role: 'sub' }
    return { style: FALLBACK_STYLE, color: FALLBACK_STYLE.line_color, role: node.parent ? 'main' : 'floating' }
  }

  const visit = (id: string, depth: number, hidden: boolean): number => {
    const node = sheet.nodes[id]
    if (!node) return 0
    const r = resolved?.nodes[id]
    const { style: given, color, role } = r
      ? { style: r.style as Full, color: r.branch_color, role: r.role }
      : guess(node)
    // A closed task is struck through; that is part of the picture and of every export.
    const closed = node.task?.status === 'done' || node.task?.status === 'cancelled'
    const fitted = fitStyle(node, given, measure)
    const style = closed ? { ...fitted, strike: true } : fitted
    const scene: SceneNode = {
      id,
      node,
      role,
      depth,
      isCentral: role === 'central',
      color,
      style,
      hidden,
      descendants: 0,
      ...measureNode(node, style, measure, node.task ? subtasks(sheet, id) : null, node.column_status ? node.children.filter((c) => sheet.nodes[c]).length : null),
    }
    nodes.set(id, scene)
    order.push(scene)
    let count = 0
    for (const child of node.children) count += 1 + visit(child, depth + 1, hidden || node.collapsed)
    scene.descendants = count
    return count
  }

  sheet.roots.forEach((root) => visit(root, 0, false))
  return { nodes, order, sheetStyle, strokes: visibleStrokes(sheet) }
}

/**
 * Where the text block sits, in the node's local coordinates (shape top-left
 * = 0,0). Shared by drawing and the inline editor so both line up exactly.
 */
export function textBox(n: SceneNode) {
  const s = n.style
  const box = n.label ?? { x: (n.w - n.content.w) / 2, y: (n.h - n.content.h) / 2 + n.dy, w: n.content.w, h: n.content.h }
  const prefixW = n.prefix.length * (n.badgeSize + BADGE_GAP)
  const suffixW = n.suffix.length * (n.badgeSize + BADGE_GAP)
  const textH = Math.max(1, n.text.lines.length) * n.lineHeight
  // An image sits at the top of the content block; the text row fills the rest.
  const imageH = n.image ? n.image.h + IMAGE_GAP : 0
  // A table sits at the bottom of the content block.
  const tableH = n.table ? n.table.h + IMAGE_GAP : 0
  const rowTop = box.y + imageH
  const rowH = box.h - imageH - tableH
  return {
    box,
    left: box.x + s.padding_x + n.iconWidth + prefixW,
    top: rowTop + (rowH - textH) / 2,
    areaW: box.w - 2 * s.padding_x - n.iconWidth - prefixW - suffixW,
    textH,
    /** Vertical centre of the text row, for badges and the icon. */
    rowMid: rowTop + rowH / 2,
    image: n.image && { x: box.x + (box.w - n.image.w) / 2, y: box.y + s.padding_y, w: n.image.w, h: n.image.h },
    table: n.table && { x: box.x + (box.w - n.table.w) / 2, y: box.y + box.h - s.padding_y - n.table.h },
  }
}

/** The shape's rectangle in world units. */
export function nodeRect(n: SceneNode): Rect {
  return { x: n.node.position.x - n.w / 2, y: n.node.position.y - n.h / 2, w: n.w, h: n.h }
}

/** Shape plus outside label, for culling, fitting and rubber-band selection. */
export function nodeBounds(n: SceneNode): Rect {
  const r = nodeRect(n)
  if (!n.label) return r
  return unionRects([r, { x: r.x + n.label.x, y: r.y + n.label.y, w: n.label.w, h: n.label.h }])!
}

/**
 * Sizes for the layout engine: shape size, widened symmetrically to include
 * an outside label, plus the style's margin.
 */
export function nodeSizes(scene: Scene): Record<string, NodeSize> {
  const out: Record<string, NodeSize> = {}
  for (const n of scene.order) {
    const b = nodeBounds(n)
    const c = n.node.position
    const halfW = Math.max(c.x - b.x, b.x + b.w - c.x)
    const halfH = Math.max(c.y - b.y, b.y + b.h - c.y)
    out[n.id] = { w: 2 * halfW, h: 2 * halfH, margin: n.style.margin }
  }
  return out
}

/** Shape sizes without outside labels: lines of diagrams end at the shape. */
export function shapeSizes(scene: Scene): Record<string, NodeSize> {
  const out: Record<string, NodeSize> = {}
  for (const n of scene.order) out[n.id] = { w: n.w, h: n.h, margin: n.style.margin }
  return out
}

/** Bounding box of all visible nodes, or null for an empty sheet. */
export function contentBounds(scene: Scene): Rect | null {
  return unionRects([...scene.order.filter((n) => !n.hidden).map(nodeBounds), ...scene.strokes.map(strokeBounds)])
}

/**
 * `ids` plus everything that lies on a moved container or activity (by its
 * centre): lanes and elements of a pool, boundary events of a task.
 */
export function withContained(scene: Scene, ids: Set<string>): Set<string> {
  const out = new Set(ids)
  const carriers = [...ids].map((id) => scene.nodes.get(id)).filter((n): n is SceneNode => !!n && !!n.node.kind && (isContainer(n.node.kind) || /^bpmn\.(task|subprocess|call_activity)/.test(n.node.kind)))
  if (!carriers.length) return out
  for (const n of scene.order) {
    if (out.has(n.id) || !n.node.kind) continue
    const c = n.node.position
    const inside = carriers.some((k) => {
      const r = nodeRect(k)
      // Only smaller things ride along, and boundary events only on activities.
      if (!isContainer(k.node.kind) && !n.node.kind!.startsWith('bpmn.boundary')) return false
      const grow = isContainer(k.node.kind) ? 0 : 20
      return n.w * n.h < k.w * k.h && c.x >= r.x - grow && c.x <= r.x + r.w + grow && c.y >= r.y - grow && c.y <= r.y + r.h + grow
    })
    if (inside) out.add(n.id)
  }
  return out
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

/** How far the handwriting of a topic reaches from its centre, in each direction, or null without any. */
export function inkReach(node: Pick<Node, 'ink'>): { x: number; y: number } | null {
  if (!node.ink.length) return null
  let x = 0
  let y = 0
  for (const s of node.ink) {
    const m = s.width / 2 + 1
    for (let i = 0; i + 2 < s.points.length; i += 3) {
      x = Math.max(x, Math.abs(s.origin.x + s.points[i]) + m)
      y = Math.max(y, Math.abs(s.origin.y + s.points[i + 1]) + m)
    }
  }
  return { x, y }
}

/** Kind of a sticky note on the board (not a notation element). */
export const STICKY = 'board.sticky'

/**
 * A sticky note keeps its size; its text gets smaller until all of it fits,
 * as on a paper note (down to 9 units).
 */
function fitSticky(node: Node, style: Full, measure: MeasureFn): Full {
  const size = node.size!
  const room = { w: Math.max(MIN_TEXT_WIDTH, size.x - 2 * style.padding_x), h: size.y - 2 * style.padding_y }
  let font = style.font_size
  for (let i = 0; i < 30 && font > 9; i++) {
    const s = { ...style, font_size: font }
    const text = layoutText(node.text, node.spans ?? [], baseText(s), room.w, measure)
    const longest = Math.max(0, ...node.text.split(/\s+/).map((word) => measure(word, cssFont(s.font_family, font, s.font_weight, s.italic))))
    if (Math.max(1, text.lines.length) * font * s.line_height <= room.h && longest <= room.w) break
    font = Math.max(9, Math.floor(font * 0.92 * 10) / 10)
  }
  return font === style.font_size ? style : { ...style, font_size: font }
}

/** Size of the symbol that marks a diagram element's type. */
const SYMBOL = 16

/**
 * Where the type symbol of a diagram element sits, relative to its top-left
 * corner: ArchiMate elements carry it top right, typed BPMN tasks top left.
 * In a hexagon it moves in to the end of the top edge. Null for topics,
 * containers and elements without a symbol.
 */
export function symbolBox(kind: string | null | undefined, shape: string, w: number, h: number): Rect | null {
  if (!kind || isBanded(kind) || isTitledContainer(kind)) return null
  if (kind.startsWith('archimate.')) {
    const inset = shape === 'hexagon' ? Math.min(h * 0.35, w / 3) : 0
    return { x: w - inset - SYMBOL - 4, y: 4, w: SYMBOL, h: SYMBOL }
  }
  if (/^bpmn\.task\.\w+/.test(kind)) return { x: 6, y: 6, w: SYMBOL, h: SYMBOL }
  return null
}
