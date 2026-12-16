import { describe, expect, it } from 'vitest'
import type { Node } from '../generated/Node'
import type { Sheet } from '../generated/Sheet'
import { deleteSelection, indexAfter, moveNodes, selectionAfterDelete } from '../ops'
import { clipToRect, crossEdge, treeConnector } from './geometry'
import { neighbour, placeChild, placeSiblingBelow } from './navigation'
import type { ResolvedSheet } from '../generated/ResolvedSheet'
import { buildScene, contentBounds, FALLBACK_STYLE, measureNode, nodeRect, resizable, symbolBox, topmost, withDescendants, type Full } from './scene'
import { layoutText, type BaseText } from './richtext'
import { outerSize, shapePath } from './shapes'
import type { MeasureFn } from './text'
import {
  fitTo,
  gridPhase,
  gridStep,
  MAX_ZOOM,
  MIN_ZOOM,
  panBy,
  toScreen,
  toWorld,
  visibleWorld,
  zoomAt,
  type Viewport,
} from './viewport'

/** Deterministic stand-in for canvas text measurement: 8 px per character, 10 when bold. */
const measure: MeasureFn = (text, font) => text.length * (/\b(7|8|9)00\b/.test(font) ? 10 : 8)

const vp: Viewport = { cx: 0, cy: 0, zoom: 1, width: 1000, height: 800 }

function node(id: string, parent: string | null, children: string[], x: number, y: number, text = id): Node {
  return { id, parent, children, text, position: { x, y }, collapsed: false, pinned: false, kind: null, size: null, note_ref: null, ink: [], page: null, note_ink: [], study: false, cards: [], reviews: {}, task: null, column_status: null, people: [], owners: [], links: [], attachments: [], spans: [], note: '', table: null, tags: [], properties: [], template: null, style: {} }
}

/** root -> a (right), b (left); a -> a1; plus cross edge a1 -> b */
function sheet(): Sheet {
  return {
    id: 's',
    name: 'S',
    kind: 'mindmap',
    roots: ['root'],
    nodes: {
      root: node('root', null, ['a', 'b'], 0, 0, 'Central'),
      a: node('a', 'root', ['a1'], 200, 0),
      b: node('b', 'root', [], -200, 0),
      a1: node('a1', 'a', [], 350, 0),
    },
    edges: { e: { id: 'e', source: 'a1', target: 'b', label: '', source_anchor: null, target_anchor: null, kind: null, template: null, style: {} } },
    style: {},
    layout: 'free',
    frames: {}, strokes: [], layers: [],
  }
}

/** Stand-in for the core's resolution: bigger central topic, coloured main branches. */
function resolve(s: Sheet): ResolvedSheet {
  const central: Full = { ...FALLBACK_STYLE, shape: 'rounded_rectangle', font_size: 20, padding_x: 24, padding_y: 15 }
  const main: Full = { ...FALLBACK_STYLE, shape: 'rounded_rectangle', font_size: 16, padding_x: 16, padding_y: 10 }
  const colors: Record<string, string> = { root: '#1c7ed6ff', a: '#e8590cff', a1: '#e8590cff', b: '#2f9e44ff' }
  const nodes: ResolvedSheet['nodes'] = {}
  for (const id of Object.keys(s.nodes)) {
    const depth = id === 'root' ? 0 : id === 'a1' ? 2 : 1
    nodes[id] = {
      role: depth === 0 ? 'central' : depth === 1 ? 'main' : 'sub',
      depth,
      branch_color: colors[id] ?? '#868e96ff',
      style: depth === 0 ? central : depth === 1 ? main : FALLBACK_STYLE,
    }
  }
  return { sheet: FALLBACK_STYLE, nodes, edges: {}, frames: {} }
}

const scene0 = (s: Sheet = sheet()) => buildScene(s, resolve(s), measure)

describe('viewport', () => {
  it('converts between world and screen', () => {
    const v = { ...vp, cx: 100, cy: -50, zoom: 2 }
    const s = toScreen(v, { x: 110, y: -40 })
    expect(s).toEqual({ x: 520, y: 420 })
    expect(toWorld(v, s)).toEqual({ x: 110, y: -40 })
  })

  it('zooms around the anchor and respects limits', () => {
    const anchor = { x: 200, y: 100 }
    const before = toWorld(vp, anchor)
    const z = zoomAt(vp, anchor, 3)
    const after = toWorld(z, anchor)
    expect(after.x).toBeCloseTo(before.x, 9)
    expect(after.y).toBeCloseTo(before.y, 9)
    expect(zoomAt(vp, anchor, 1e9).zoom).toBe(MAX_ZOOM)
    expect(zoomAt(vp, anchor, 1e-9).zoom).toBe(MIN_ZOOM)
  })

  it('pans with the pointer', () => {
    const p = panBy({ ...vp, zoom: 2 }, 100, -40)
    expect(p.cx).toBe(-50)
    expect(p.cy).toBe(20)
  })

  it('stays exact far away from the origin (unbounded canvas)', () => {
    const far = { ...vp, cx: 3.5e12, cy: -8e11, zoom: 1.7 }
    const s = toScreen(far, { x: 3.5e12 + 10, y: -8e11 - 5 })
    expect(s.x).toBeCloseTo(500 + 17, 3)
    expect(s.y).toBeCloseTo(400 - 8.5, 3)
    const phase = gridPhase(far, gridStep(far.zoom))
    expect(Number.isFinite(phase.x) && phase.x >= 0).toBe(true)
  })

  it('adapts grid density to the zoom', () => {
    for (const z of [0.02, 0.1, 0.5, 1, 4, 40]) {
      const px = gridStep(z) * z
      expect(px).toBeGreaterThanOrEqual(14)
      expect(px).toBeLessThan(24 * 40 + 1)
    }
    expect(gridStep(1)).toBe(24)
    expect(gridStep(0.1)).toBe(600)
  })

  it('fits content without zooming beyond 100 %', () => {
    const small = fitTo(vp, { x: 0, y: 0, w: 100, h: 50 })
    expect(small.zoom).toBe(1)
    expect([small.cx, small.cy]).toEqual([50, 25])
    const big = fitTo(vp, { x: -5000, y: -1000, w: 10000, h: 2000 })
    expect(big.zoom).toBeCloseTo((1000 - 128) / 10000)
  })

  it('computes the visible world area', () => {
    expect(visibleWorld({ ...vp, zoom: 2 })).toEqual({ x: -250, y: -200, w: 500, h: 400 })
  })
})

describe('text layout', () => {
  const base: BaseText = { family: 'Inter', size: 14, weight: 400, italic: false, underline: false, strike: false, color: '#000000ff' }
  const lines = (text: string, max: number, spans: Parameters<typeof layoutText>[1] = []) =>
    layoutText(text, spans, base, max, measure).lines.map((l) => l.runs.map((r) => r.text).join(''))

  it('wraps at word boundaries', () => {
    expect(lines('aaa bbb ccc', 7 * 8)).toEqual(['aaa bbb', 'ccc'])
  })
  it('keeps explicit line breaks and empty lines', () => {
    expect(lines('a\n\nb', 100)).toEqual(['a', '', 'b'])
  })
  it('breaks words longer than a line', () => {
    expect(lines('abcdefghij', 4 * 8)).toEqual(['abcd', 'efgh', 'ij'])
  })
  it('never loses characters and respects the width', () => {
    const text = 'Der schnelle braune Fuchs springt über den faulen Hund, unaufhaltsam.'
    const layout = layoutText(text, [], base, 80, measure)
    expect(layout.lines.map((l) => l.runs.map((r) => r.text).join('')).join('').replace(/\s+/g, '')).toBe(text.replace(/\s+/g, ''))
    for (const l of layout.lines) expect(l.width).toBeLessThanOrEqual(80)
  })
  it('splits formatted parts into runs and measures them in their font', () => {
    const bold = { start: 6, end: 10, style: { bold: true, color: '#ff0000ff' } }
    const layout = layoutText('Hallo Welt!', [bold], base, 500, measure)
    const runs = layout.lines[0].runs
    expect(runs.map((r) => r.text)).toEqual(['Hallo ', 'Welt', '!'])
    expect(runs[1].weight).toBe(700)
    expect(runs[1].color).toBe('#ff0000ff')
    expect(layout.width).toBe(6 * 8 + 4 * 10 + 8)
  })
  it('counts characters, not UTF-16 units', () => {
    const layout = layoutText('😀ab', [{ start: 1, end: 2, style: { italic: true } }], base, 500, measure)
    expect(layout.lines[0].runs.map((r) => [r.text, r.italic])).toEqual([['😀', false], ['a', true], ['b', false]])
  })
})

describe('shapes', () => {
  const kinds = ['rectangle', 'rounded_rectangle', 'ellipse', 'diamond', 'hexagon', 'parallelogram', 'cylinder', 'document', 'cloud', 'speech_bubble', 'star', 'arrow', 'note', 'underline', 'plain'] as const
  it('every shape has a finite path and is at least as big as its content', () => {
    for (const k of kinds) {
      const box = outerSize(k, 100, 40)
      expect(box.w, k).toBeGreaterThanOrEqual(100)
      expect(box.h, k).toBeGreaterThanOrEqual(40)
      const d = shapePath(k, box.w, box.h, 8)
      expect(d.startsWith('M'), k).toBe(true)
      expect(d).not.toMatch(/NaN|Infinity/)
    }
  })
})

describe('scene', () => {
  it('a picture fills a topic sized by hand, keeping its proportions; without a size it is a thumbnail', () => {
    const photo = { id: 'p', kind: 'image' as const, asset: 'a.png', file_name: 'a.png', mime_type: 'image/png', size: 1, duration_ms: null, width: 800, height: 400 }
    const auto = { ...node('n', null, [], 0, 0, 'Foto'), attachments: [photo] }
    const small = measureNode(auto, FALLBACK_STYLE, measure)
    expect(small.image).toMatchObject({ w: 240, h: 120 })
    const big = measureNode({ ...auto, size: { x: 600, y: 400 } }, FALLBACK_STYLE, measure)
    expect([big.w, big.h]).toEqual([600, 400])
    expect(big.image!.w).toBeGreaterThan(400)
    expect(big.image!.w / big.image!.h).toBeCloseTo(2, 1)
    expect(big.image!.w).toBeLessThanOrEqual(600 - 2 * FALLBACK_STYLE.padding_x)
    const tiny = measureNode({ ...auto, size: { x: 60, y: 40 } }, FALLBACK_STYLE, measure)
    expect(tiny.image!.w).toBeLessThan(60)
    expect(tiny.image!.w).toBeGreaterThanOrEqual(1)
  })

  it('topics with a picture or a file can be sized by hand, plain topics and tables cannot', () => {
    const plain = node('n', null, [], 0, 0)
    const file = { id: 'f', kind: 'file' as const, asset: 'a.pdf', file_name: 'a.pdf', mime_type: 'application/pdf', size: 1, duration_ms: null, width: null, height: null }
    expect(resizable(plain)).toBe(false)
    expect(resizable({ ...plain, attachments: [file] })).toBe(true)
    expect(resizable({ ...plain, size: { x: 100, y: 60 } })).toBe(true)
    expect(resizable({ ...plain, attachments: [file], table: { header: true, rows: [['a']] } as never })).toBe(false)
  })

  it('assigns depth, branch colours and sizes', () => {
    const scene = scene0()
    const root = scene.nodes.get('root')!
    const a = scene.nodes.get('a')!
    const a1 = scene.nodes.get('a1')!
    expect([root.depth, a.depth, a1.depth]).toEqual([0, 1, 2])
    expect(root.isCentral).toBe(true)
    expect(a1.color).toBe(a.color)
    expect(scene.nodes.get('b')!.color).not.toBe(a.color)
    expect(root.style.font_size).toBeGreaterThan(a1.style.font_size)
    expect(root.w).toBeGreaterThan(measure('Central', ''))
    expect(root.descendants).toBe(3)
  })

  it('hides descendants of collapsed nodes', () => {
    const s = sheet()
    s.nodes.a.collapsed = true
    const scene = scene0(s)
    expect(scene.nodes.get('a')!.hidden).toBe(false)
    expect(scene.nodes.get('a1')!.hidden).toBe(true)
    const b = contentBounds(scene)!
    expect(b.x + b.w).toBeLessThan(350)
  })

  it('uses a neighbour\'s look for topics the core has not resolved yet', () => {
    const s = sheet()
    s.nodes.root.children.push('new')
    s.nodes.new = node('new', 'root', [], 200, 100)
    const scene = buildScene(s, resolve(sheet()), measure)
    expect(scene.nodes.get('new')!.style.font_size).toBe(16)
    expect(scene.nodes.get('new')!.role).toBe('main')
  })

  it('grows shapes around their content', () => {
    const s = sheet()
    const r = resolve(s)
    r.nodes.b.style = { ...r.nodes.b.style, shape: 'ellipse' }
    const ellipse = buildScene(s, r, measure).nodes.get('b')!
    expect(ellipse.w).toBeGreaterThan(ellipse.content.w)
    expect(ellipse.h).toBeGreaterThan(ellipse.content.h)
  })

  it('places outside labels next to a compact shape', () => {
    const s = sheet()
    const r = resolve(s)
    r.nodes.b.style = { ...r.nodes.b.style, shape: 'ellipse', label_position: 'below' }
    const n = buildScene(s, r, measure).nodes.get('b')!
    expect(n.w).toBe(n.h)
    expect(n.label!.y).toBeGreaterThan(n.h)
  })

  it('shows on a board column how many cards it holds', () => {
    const s = sheet()
    const plain = scene0(s).nodes.get('a')!
    expect(plain.suffix.map((x) => x.kind)).not.toContain('cards')
    s.nodes.a.column_status = 'open'
    const column = scene0(s).nodes.get('a')!
    expect(column.suffix).toEqual([{ kind: 'cards', count: s.nodes.a.children.length }])
    expect(column.w).toBeGreaterThan(plain.w)
    // An empty column says so.
    s.nodes.a.children = []
    expect(scene0(s).nodes.get('a')!.suffix).toEqual([{ kind: 'cards', count: 0 }])
  })

  it('makes room for task and indicator badges', () => {
    const s = sheet()
    const plain = scene0(s).nodes.get('b')!.w
    s.nodes.b.task = { status: 'open', priority: 2, progress: null, start: null, due: null, completed: null, assignees: [], project: '', subject: '' }
    s.nodes.b.links = [{ id: 'l', title: '', target: { type: 'url', url: 'https://x' } }]
    const scene = scene0(s)
    const b = scene.nodes.get('b')!
    expect(b.prefix.map((x) => x.kind)).toEqual(['task', 'priority'])
    expect(b.suffix.map((x) => x.kind)).toEqual(['links'])
    expect(b.w).toBeGreaterThan(plain)
  })

  it('finds subtrees and topmost selections', () => {
    const s = sheet()
    expect([...withDescendants(s, ['a'])].sort()).toEqual(['a', 'a1'])
    expect(topmost(s, ['a1', 'a', 'b'])).toEqual(['a', 'b'])
  })
})

describe('navigation and placement', () => {
  const scene = scene0()

  it('moves focus spatially', () => {
    expect(neighbour(scene, 'root', 'right')).toBe('a')
    expect(neighbour(scene, 'root', 'left')).toBe('b')
    expect(neighbour(scene, 'a', 'right')).toBe('a1')
    expect(neighbour(scene, 'root', 'up')).toBeNull()
  })

  it('balances children of the central topic', () => {
    const s = sheet()
    s.nodes.root.children.push('c')
    s.nodes.c = node('c', 'root', [], 200, 80)
    const sc = scene0(s)
    const p = placeChild(sc, s, 'root', { w: 80, h: 30 })
    expect(p.x).toBeLessThan(0)
  })

  it('places new children beside the parent without overlap', () => {
    const s = sheet()
    const p = placeChild(scene, s, 'a', { w: 80, h: 30 })
    expect(p.x).toBeGreaterThan(200)
    const r1 = nodeRect(scene.nodes.get('a1')!)
    expect(p.y - 15).toBeGreaterThanOrEqual(r1.y + r1.h)
  })

  it('places siblings below, aligned on the same edge', () => {
    const size = { w: 120, h: 30 }
    const p = placeSiblingBelow(scene, 'b', size)
    const b = scene.nodes.get('b')!
    expect(p.y).toBeGreaterThan(b.node.position.y + b.h / 2)
    // Left side: right edges align.
    expect(p.x + size.w / 2).toBeCloseTo(b.node.position.x + b.w / 2)
  })
})

describe('geometry', () => {
  it('connects parent and child on facing sides', () => {
    const d = treeConnector({ x: 0, y: 0, w: 100, h: 40 }, { x: 200, y: 100, w: 80, h: 30 }, false)
    expect(d.startsWith('M100,20 ')).toBe(true)
    expect(d.endsWith(' 200,115')).toBe(true)
  })

  it('clips cross edges at the box border', () => {
    const p = clipToRect({ x: 0, y: 0, w: 100, h: 40 }, { x: 500, y: 20 }, 0)
    expect(p).toEqual({ x: 100, y: 20 })
    const { mid } = crossEdge({ x: 0, y: 0, w: 10, h: 10 }, { x: 100, y: 0, w: 10, h: 10 })
    expect(mid.x).toBeGreaterThan(0)
  })
})

describe('commands built by the UI', () => {
  it('deletes subtrees once and skips edges that go with them', () => {
    const s = sheet()
    const cmd = deleteSelection(s, ['a1', 'a'], ['e'])
    expect(cmd).toEqual({ type: 'batch', commands: [{ type: 'remove_node', sheet: 's', node: 'a' }] })
    const onlyEdge = deleteSelection(s, [], ['e'])
    expect(onlyEdge).toEqual({ type: 'batch', commands: [{ type: 'remove_edge', sheet: 's', edge: 'e' }] })
    expect(deleteSelection(s, [], [])).toBeNull()
  })

  it('moves and optionally reparents', () => {
    const s = sheet()
    const moves = [{ node: 'b', position: { x: 1, y: 2 } }]
    expect(moveNodes(s, moves, null)).toEqual({ type: 'move_nodes', sheet: 's', moves })
    expect(moveNodes(s, moves, { ids: ['b'], parent: 'a' })).toEqual({
      type: 'batch',
      commands: [
        { type: 'reparent_node', sheet: 's', node: 'b', parent: 'a', index: 1 },
        { type: 'move_nodes', sheet: 's', moves },
      ],
    })
  })

  it('computes sibling index and selection after delete', () => {
    const s = sheet()
    expect(indexAfter(s, 'a')).toEqual({ parent: 'root', index: 1 })
    expect(selectionAfterDelete(s, ['a1'])).toBe('a')
    expect(selectionAfterDelete(s, ['root'])).toBeNull()
  })
})

describe('diagram elements with text that does not fit their fixed size', () => {
  // An ArchiMate capability as the palette places it: 130 × 60, 13 pt, centred text.
  const style: Full = { ...FALLBACK_STYLE, shape: 'rounded_rectangle', font_size: 13, line_height: 1.35, padding_x: 8, padding_y: 6, text_align: 'center', max_text_width: 160 }
  const el = (text: string, extra: object = {}) => ({ ...node('e', null, [], 0, 0, text), kind: 'archimate.Capability', size: { x: 130, y: 60 }, ...extra })
  /** True when a line of the text lies over the element's symbol. */
  const overSymbol = (text: string, extra: object = {}) => {
    const n = el(text, extra)
    const m = measureNode(n, style, measure)
    const box = symbolBox(n.kind, (extra as { shape?: string }).shape ?? style.shape, m.w, m.h)!
    const lineH = style.font_size * style.line_height
    const top = (m.h - m.text.lines.length * lineH) / 2
    return m.text.lines.some((line, i) => {
      const y0 = top + i * lineH
      const x1 = m.w / 2 + line.width / 2
      return y0 < box.y + box.h && y0 + lineH > box.y && x1 > box.x
    })
  }

  it('a short label leaves the element as it is', () => {
    const m = measureNode(el('Status'), style, measure)
    expect([m.w, m.h]).toEqual([130, 60])
  })

  it('the element grows in height until the text and its padding fit', () => {
    const m = measureNode(el('Migration will continue parallely to fixing'), style, measure)
    const textH = m.text.lines.length * 13 * 1.35
    expect(m.text.lines.length).toBeGreaterThanOrEqual(3)
    expect(m.w).toBe(130)
    expect(m.h).toBeGreaterThanOrEqual(textH + 2 * 6)
  })

  it('no line of the text lies over the symbol in the corner', () => {
    // Two lines whose first is wide: at 60 high it would run under the symbol.
    expect(overSymbol('Hansen fix any issues')).toBe(false)
    expect(overSymbol('Michael to Compare and Check')).toBe(false)
  })

  it('in a hexagon the symbol sits inside the shape, on its top edge', () => {
    const box = symbolBox('archimate.Capability', 'hexagon', 172, 85)!
    const inset = Math.min(85 * 0.35, 172 / 3)
    expect(box.x + box.w).toBeLessThanOrEqual(172 - inset)
    expect(box.x).toBeGreaterThan(172 / 2)
    // A plain box keeps it in the top right corner; topics and containers have none.
    expect(symbolBox('archimate.Capability', 'rounded_rectangle', 130, 60)).toEqual({ x: 110, y: 4, w: 16, h: 16 })
    expect(symbolBox(null, 'rounded_rectangle', 130, 60)).toBeNull()
    expect(symbolBox('archimate.Grouping', 'rectangle', 300, 200)).toBeNull()
  })
})
