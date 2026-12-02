import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import type { Sheet } from '../generated/Sheet'
import { crossEdge, treeConnector } from './geometry'
import { NodeView } from './NodeView'
import { EMPTY_SELECTION, type Selection } from './selection'
import { sideOf } from './navigation'
import { nodeRect, withDescendants, topmost, type Scene, type SceneNode } from './scene'
import {
  gridPhase,
  gridStep,
  intersects,
  panBy,
  toScreen,
  toWorld,
  visibleWorld,
  zoomAt,
  type Rect,
  type Vec,
  type Viewport,
} from './viewport'


interface Props {
  sheet: Sheet
  scene: Scene
  viewport: Viewport
  onViewport: (vp: Viewport) => void
  selection: Selection
  onSelection: (s: Selection) => void
  /** Space held: left-drag pans instead of selecting. */
  panMode: boolean
  editingId: string | null
  onEditNode: (id: string) => void
  onEditEdge: (id: string) => void
  onMove: (moves: { node: string; position: Vec }[], reparent: { ids: string[]; parent: string } | null) => void
  onToggleCollapse: (id: string) => void
  onCreateAt: (world: Vec) => void
  children?: React.ReactNode
}

type Interaction =
  | { kind: 'pan'; last: Vec; pointer: number }
  | { kind: 'drag'; start: Vec; pointer: number; ids: string[]; moving: Set<string>; active: boolean }
  | { kind: 'marquee'; start: Vec; pointer: number; additive: boolean; base: Selection }

const DRAG_THRESHOLD = 4
const CULL_MARGIN_PX = 240

export function Canvas(props: Props) {
  const { sheet, scene, viewport: vp, onViewport, selection, onSelection } = props
  const containerRef = useRef<HTMLDivElement>(null)
  const interaction = useRef<Interaction | null>(null)
  const [dragOffset, setDragOffset] = useState<{ ids: Set<string>; dx: number; dy: number } | null>(null)
  const [dropTarget, setDropTarget] = useState<string | null>(null)
  const [marquee, setMarquee] = useState<Rect | null>(null)
  const [hovered, setHovered] = useState<string | null>(null)
  const [panning, setPanning] = useState(false)

  // Latest props for native listeners registered once.
  const latest = useRef({ vp, onViewport })
  useLayoutEffect(() => {
    latest.current = { vp, onViewport }
  })

  // Wheel: pinch / Ctrl / Cmd zooms around the pointer, plain wheel pans.
  // Safari/WKWebView pinch arrives as gesture events instead.
  useEffect(() => {
    const el = containerRef.current!
    const local = (e: { clientX: number; clientY: number }) => {
      const r = el.getBoundingClientRect()
      return { x: e.clientX - r.left, y: e.clientY - r.top }
    }
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const { vp, onViewport } = latest.current
      const scale = e.deltaMode === 1 ? 16 : 1
      if (e.ctrlKey || e.metaKey) {
        onViewport(zoomAt(vp, local(e), Math.exp(-e.deltaY * scale * 0.01)))
      } else {
        const dx = e.shiftKey && e.deltaX === 0 ? e.deltaY : e.deltaX
        const dy = e.shiftKey && e.deltaX === 0 ? 0 : e.deltaY
        onViewport(panBy(vp, -dx * scale, -dy * scale))
      }
    }
    let gestureScale = 1
    const onGestureStart = (e: Event) => {
      e.preventDefault()
      gestureScale = 1
    }
    const onGestureChange = (e: Event) => {
      e.preventDefault()
      const g = e as Event & { scale: number; clientX: number; clientY: number }
      const { vp, onViewport } = latest.current
      onViewport(zoomAt(vp, local(g), g.scale / gestureScale))
      gestureScale = g.scale
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    el.addEventListener('gesturestart', onGestureStart)
    el.addEventListener('gesturechange', onGestureChange)
    return () => {
      el.removeEventListener('wheel', onWheel)
      el.removeEventListener('gesturestart', onGestureStart)
      el.removeEventListener('gesturechange', onGestureChange)
    }
  }, [])

  const local = (e: { clientX: number; clientY: number }): Vec => {
    const r = containerRef.current!.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }

  /** Node rectangle in world units including any drag preview offset. */
  const worldRect = (n: SceneNode): Rect => {
    const r = nodeRect(n)
    if (dragOffset?.ids.has(n.id)) return { ...r, x: r.x + dragOffset.dx, y: r.y + dragOffset.dy }
    return r
  }
  const screenRect = (n: SceneNode): Rect => {
    const r = worldRect(n)
    const p = toScreen(vp, r)
    return { x: p.x, y: p.y, w: r.w * vp.zoom, h: r.h * vp.zoom }
  }

  const nodeAt = (world: Vec, exclude: Set<string>): string | null => {
    for (let i = scene.order.length - 1; i >= 0; i--) {
      const n = scene.order[i]
      if (n.hidden || exclude.has(n.id)) continue
      const r = nodeRect(n)
      if (world.x >= r.x && world.x <= r.x + r.w && world.y >= r.y && world.y <= r.y + r.h) return n.id
    }
    return null
  }

  const onPointerDown = (e: ReactPointerEvent) => {
    const target = e.target as Element
    if (target.closest('.overlay')) return
    const p = local(e)
    containerRef.current!.focus({ preventScroll: true })

    if (e.button === 1 || (e.button === 0 && props.panMode)) {
      e.preventDefault()
      interaction.current = { kind: 'pan', last: p, pointer: e.pointerId }
      setPanning(true)
      ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
      return
    }
    if (e.button !== 0) return

    const toggle = target.closest('[data-toggle]')?.getAttribute('data-toggle')
    if (toggle) {
      props.onToggleCollapse(toggle)
      return
    }

    const nodeId = target.closest('[data-node]')?.getAttribute('data-node')
    const edgeId = target.closest('[data-edge]')?.getAttribute('data-edge')
    const additive = e.shiftKey || e.metaKey || e.ctrlKey

    if (nodeId) {
      let nodes = selection.nodes
      if (additive) {
        nodes = nodes.includes(nodeId) ? nodes.filter((id) => id !== nodeId) : [...nodes, nodeId]
        onSelection({ nodes, edges: selection.edges })
      } else if (!nodes.includes(nodeId)) {
        nodes = [nodeId]
        onSelection({ nodes, edges: [] })
      } else {
        // Keep the multi-selection for dragging, but move focus to this node.
        nodes = [...nodes.filter((id) => id !== nodeId), nodeId]
        onSelection({ nodes, edges: selection.edges })
      }
      if (nodes.includes(nodeId)) {
        const ids = topmost(sheet, nodes)
        interaction.current = {
          kind: 'drag',
          start: p,
          pointer: e.pointerId,
          ids,
          moving: withDescendants(sheet, ids),
          active: false,
        }
        ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
      }
      return
    }

    if (edgeId) {
      const edges = additive
        ? selection.edges.includes(edgeId)
          ? selection.edges.filter((id) => id !== edgeId)
          : [...selection.edges, edgeId]
        : [edgeId]
      onSelection({ nodes: additive ? selection.nodes : [], edges })
      return
    }

    // Empty canvas: rubber-band selection.
    interaction.current = { kind: 'marquee', start: p, pointer: e.pointerId, additive, base: additive ? selection : EMPTY_SELECTION }
    if (!additive) onSelection(EMPTY_SELECTION)
    ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
  }

  const onPointerMove = (e: ReactPointerEvent) => {
    const it = interaction.current
    const p = local(e)
    if (!it) {
      const id = (e.target as Element).closest('[data-node]')?.getAttribute('data-node') ?? null
      if (id !== hovered) setHovered(id)
      return
    }
    if (it.pointer !== e.pointerId) return

    if (it.kind === 'pan') {
      onViewport(panBy(vp, p.x - it.last.x, p.y - it.last.y))
      it.last = p
    } else if (it.kind === 'drag') {
      const dx = p.x - it.start.x
      const dy = p.y - it.start.y
      if (!it.active && Math.hypot(dx, dy) < DRAG_THRESHOLD) return
      it.active = true
      setDragOffset({ ids: it.moving, dx: dx / vp.zoom, dy: dy / vp.zoom })
      setDropTarget(nodeAt(toWorld(vp, p), it.moving))
    } else {
      const r: Rect = {
        x: Math.min(it.start.x, p.x),
        y: Math.min(it.start.y, p.y),
        w: Math.abs(p.x - it.start.x),
        h: Math.abs(p.y - it.start.y),
      }
      setMarquee(r)
      const tl = toWorld(vp, r)
      const world: Rect = { x: tl.x, y: tl.y, w: r.w / vp.zoom, h: r.h / vp.zoom }
      const hits = scene.order.filter((n) => !n.hidden && intersects(nodeRect(n), world)).map((n) => n.id)
      const nodes = [...new Set([...it.base.nodes, ...hits])]
      onSelection({ nodes, edges: it.base.edges })
    }
  }

  const finish = (e: ReactPointerEvent) => {
    const it = interaction.current
    if (!it || it.pointer !== e.pointerId) return
    interaction.current = null
    if (it.kind === 'drag' && it.active && dragOffset) {
      const moves = [...it.moving].map((id) => {
        const pos = sheet.nodes[id].position
        return { node: id, position: { x: pos.x + dragOffset.dx, y: pos.y + dragOffset.dy } }
      })
      props.onMove(moves, dropTarget ? { ids: it.ids, parent: dropTarget } : null)
    }
    setDragOffset(null)
    setDropTarget(null)
    setMarquee(null)
    setPanning(false)
  }

  const onDoubleClick = (e: React.MouseEvent) => {
    const target = e.target as Element
    const nodeId = target.closest('[data-node]')?.getAttribute('data-node')
    if (nodeId) return props.onEditNode(nodeId)
    const edgeId = target.closest('[data-edge]')?.getAttribute('data-edge')
    if (edgeId) return props.onEditEdge(edgeId)
    props.onCreateAt(toWorld(vp, local(e)))
  }

  // Culling: only what intersects the visible world area (plus a margin).
  const view = visibleWorld(vp, CULL_MARGIN_PX)
  const visible = scene.order.filter((n) => !n.hidden && intersects(worldRect(n), view))
  const selectedNodes = useMemo(() => new Set(selection.nodes), [selection.nodes])
  const selectedEdges = useMemo(() => new Set(selection.edges), [selection.edges])

  const connectors: { key: string; d: string; color: string; width: number }[] = []
  for (const n of scene.order) {
    if (n.hidden || !n.node.parent) continue
    const parent = scene.nodes.get(n.node.parent)
    if (!parent) continue
    const a = worldRect(parent)
    const b = worldRect(n)
    const span = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: 0, h: 0 }
    span.w = Math.max(a.x + a.w, b.x + b.w) - span.x
    span.h = Math.max(a.y + a.h, b.y + b.h) - span.y
    if (!intersects(span, view)) continue
    connectors.push({
      key: n.id,
      d: treeConnector(screenRect(parent), screenRect(n), n.depth >= 2),
      color: n.color,
      width: Math.max(1, (n.depth <= 1 ? 3 : 2) * Math.min(1, Math.sqrt(vp.zoom))),
    })
  }

  const edges = Object.values(sheet.edges).flatMap((edge) => {
    const a = scene.nodes.get(edge.source)
    const b = scene.nodes.get(edge.target)
    if (!a || !b || a.hidden || b.hidden) return []
    const ra = worldRect(a)
    const rb = worldRect(b)
    const span = { x: Math.min(ra.x, rb.x), y: Math.min(ra.y, rb.y), w: 0, h: 0 }
    span.w = Math.max(ra.x + ra.w, rb.x + rb.w) - span.x
    span.h = Math.max(ra.y + ra.h, rb.y + rb.h) - span.y
    if (!intersects(span, view)) return []
    return [{ edge, ...crossEdge(screenRect(a), screenRect(b)) }]
  })

  const step = gridStep(vp.zoom)
  const phase = gridPhase(vp, step)
  const px = step * vp.zoom
  const dotR = Math.min(1.4, Math.max(0.8, px / 24))

  const cursor = panning ? 'grabbing' : props.panMode ? 'grab' : 'default'

  return (
    <div
      ref={containerRef}
      className="canvas"
      tabIndex={-1}
      style={{ cursor }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={finish}
      onPointerCancel={finish}
      onPointerLeave={() => setHovered(null)}
      onDoubleClick={onDoubleClick}
      onContextMenu={(e) => e.preventDefault()}
      data-testid="canvas"
    >
      <svg width={vp.width} height={vp.height} className="canvas-svg">
        <defs>
          <pattern id="grid" width={px} height={px} x={phase.x - dotR} y={phase.y - dotR} patternUnits="userSpaceOnUse">
            <circle cx={dotR} cy={dotR} r={dotR} fill="var(--grid)" />
          </pattern>
          <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0,1 L9,5 L0,9 z" fill="var(--edge)" />
          </marker>
          <marker id="arrow-selected" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0,1 L9,5 L0,9 z" fill="var(--selection)" />
          </marker>
        </defs>
        <rect width={vp.width} height={vp.height} fill="url(#grid)" />

        <g className="connectors">
          {connectors.map((c) => (
            <path key={c.key} d={c.d} fill="none" stroke={c.color} strokeWidth={c.width} strokeLinecap="round" />
          ))}
        </g>

        <g className="edges">
          {edges.map(({ edge, d, mid }) => {
            const sel = selectedEdges.has(edge.id)
            return (
              <g key={edge.id} data-edge={edge.id}>
                <path d={d} fill="none" stroke="transparent" strokeWidth={14} />
                <path
                  d={d}
                  fill="none"
                  stroke={sel ? 'var(--selection)' : 'var(--edge)'}
                  strokeWidth={sel ? 2.2 : 1.6}
                  strokeDasharray="6 4"
                  markerEnd={`url(#${sel ? 'arrow-selected' : 'arrow'})`}
                />
                {edge.label && vp.zoom > 0.25 && (
                  <g transform={`translate(${mid.x},${mid.y})`}>
                    <rect
                      x={-(edge.label.length * 3.6 + 8)}
                      y={-10}
                      width={edge.label.length * 7.2 + 16}
                      height={20}
                      rx={10}
                      fill="var(--panel)"
                      stroke={sel ? 'var(--selection)' : 'var(--border)'}
                    />
                    <text textAnchor="middle" y={4} fontSize={12} fill="var(--fg)" fontFamily="Inter Variable, system-ui">
                      {edge.label}
                    </text>
                  </g>
                )}
              </g>
            )
          })}
        </g>

        <g className="nodes">
          {visible.map((n) => {
            const r = screenRect(n)
            const firstChild = n.node.children[0] ? scene.nodes.get(n.node.children[0]) : undefined
            const childSide = firstChild
              ? firstChild.node.position.x >= n.node.position.x
                ? 1
                : -1
              : sideOf(scene, n)
            return (
              <NodeView
                key={n.id}
                n={n}
                sx={r.x}
                sy={r.y}
                zoom={vp.zoom}
                selected={selectedNodes.has(n.id)}
                dropTarget={dropTarget === n.id}
                hovered={hovered === n.id}
                childSide={childSide}
                editing={props.editingId === n.id}
              />
            )
          })}
        </g>

        {marquee && (
          <rect
            x={marquee.x}
            y={marquee.y}
            width={marquee.w}
            height={marquee.h}
            fill="var(--selection)"
            fillOpacity={0.08}
            stroke="var(--selection)"
            strokeDasharray="4 3"
          />
        )}
      </svg>
      {props.children}
    </div>
  )
}
