import { describe, expect, it } from 'vitest'
import type { Node } from '../generated/Node'
import type { Sheet } from '../generated/Sheet'
import { deleteSelection, indexAfter, moveNodes, selectionAfterDelete } from '../ops'
import { clipToRect, crossEdge, treeConnector } from './geometry'
import { neighbour, placeChild, placeSiblingBelow } from './navigation'
import { buildScene, contentBounds, nodeRect, topmost, withDescendants } from './scene'
import { wrapText, type MeasureFn } from './text'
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

/** Deterministic stand-in for canvas text measurement: 8 px per character. */
const measure: MeasureFn = (text) => text.length * 8

const vp: Viewport = { cx: 0, cy: 0, zoom: 1, width: 1000, height: 800 }

function node(id: string, parent: string | null, children: string[], x: number, y: number, text = id): Node {
  return { id, parent, children, text, position: { x, y }, collapsed: false, task: null, people: [], links: [], attachments: [] }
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
    edges: { e: { id: 'e', source: 'a1', target: 'b', label: '' } },
  }
}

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

describe('text wrapping', () => {
  it('wraps at word boundaries', () => {
    expect(wrapText('aaa bbb ccc', '', 7 * 8, measure)).toEqual(['aaa bbb', 'ccc'])
  })
  it('keeps explicit line breaks and empty lines', () => {
    expect(wrapText('a\n\nb', '', 100, measure)).toEqual(['a', '', 'b'])
  })
  it('breaks words longer than a line', () => {
    expect(wrapText('abcdefghij', '', 4 * 8, measure)).toEqual(['abcd', 'efgh', 'ij'])
  })
  it('never loses characters', () => {
    const text = 'Der schnelle braune Fuchs springt über den faulen Hund, unaufhaltsam.'
    const lines = wrapText(text, '', 80, measure)
    // Words longer than a line are split mid-word, so compare without whitespace.
    expect(lines.join('').replace(/\s+/g, '')).toBe(text.replace(/\s+/g, ''))
    for (const l of lines) expect(measure(l, '')).toBeLessThanOrEqual(80)
  })
})

describe('scene', () => {
  it('assigns depth, branch colours and sizes', () => {
    const scene = buildScene(sheet(), measure)
    const root = scene.nodes.get('root')!
    const a = scene.nodes.get('a')!
    const a1 = scene.nodes.get('a1')!
    expect([root.depth, a.depth, a1.depth]).toEqual([0, 1, 2])
    expect(root.isCentral).toBe(true)
    expect(a1.color).toBe(a.color)
    expect(scene.nodes.get('b')!.color).not.toBe(a.color)
    expect(root.style.fontSize).toBeGreaterThan(a1.style.fontSize)
    expect(root.w).toBeGreaterThan(measure('Central', ''))
    expect(root.descendants).toBe(3)
  })

  it('hides descendants of collapsed nodes', () => {
    const s = sheet()
    s.nodes.a.collapsed = true
    const scene = buildScene(s, measure)
    expect(scene.nodes.get('a')!.hidden).toBe(false)
    expect(scene.nodes.get('a1')!.hidden).toBe(true)
    const b = contentBounds(scene)!
    expect(b.x + b.w).toBeLessThan(350)
  })

  it('makes room for task and indicator badges', () => {
    const s = sheet()
    const plain = buildScene(s, measure).nodes.get('b')!.w
    s.nodes.b.task = { status: 'open', priority: 2, progress: null, start: null, due: null, assignees: [] }
    s.nodes.b.links = [{ id: 'l', title: '', target: { type: 'url', url: 'https://x' } }]
    const scene = buildScene(s, measure)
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
  const scene = buildScene(sheet(), measure)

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
    const sc = buildScene(s, measure)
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
