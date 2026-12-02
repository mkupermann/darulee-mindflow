import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import type { ReactNode } from 'react'
import type { ArrowHead } from '../generated/ArrowHead'
import type { Sheet } from '../generated/Sheet'
import type { Style } from '../generated/Style'
import { css, dashArray } from './color'
import { cssFont, fontStack } from './fonts'
import { attachPoints, crossEdge, linePath, taperedPath } from './geometry'
import { NodeView } from './NodeView'
import { paint } from './paint'
import { measureWithCanvas } from './text'
import { EMPTY_SELECTION, type Selection } from './selection'
import { sideOf } from './navigation'
import { nodeBounds, nodeRect, withDescendants, topmost, type Full, type Scene, type SceneNode } from './scene'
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
  /** Resolved cross-link styles by edge id. */
  edgeStyles: Record<string, Style>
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
  const worldBounds = (n: SceneNode): Rect => {
    const r = nodeBounds(n)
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
      const r = nodeBounds(n)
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
      const hits = scene.order.filter((n) => !n.hidden && intersects(nodeBounds(n), world)).map((n) => n.id)
      const nodes = [...new Set([...it.base.nodes, ...hits])]
      onSelection({ nodes, edges: it.base.edges })
    }
  }

  const finish = (e: ReactPointerEvent) => {
    const it = interaction.current
    if (!it || it.pointer !== e.pointerId) return
    interaction.current = null
    if (it.kind === 'drag' && it.active && dragOffset) {
      let { dx, dy } = dragOffset
      if (scene.sheetStyle.snap_to_grid) {
        // Snap the dragged topic's centre; its subtree moves by the same amount.
        const lead = sheet.nodes[it.ids[0]].position
        const g = scene.sheetStyle.grid_spacing
        dx = Math.round((lead.x + dx) / g) * g - lead.x
        dy = Math.round((lead.y + dy) / g) * g - lead.y
      }
      const moves = [...it.moving].map((id) => {
        const pos = sheet.nodes[id].position
        return { node: id, position: { x: pos.x + dx, y: pos.y + dy } }
      })
      props.onMove(moves, dropTarget ? { ids: it.ids, parent: dropTarget } : null)
    }
    setDragOffset(null)
    setDropTarget(null)
    setMarquee(null)
    setPanning(false)
  }

  const onDoubleClick = (e: React.MouseEvent) => {
    // The first click captures the pointer (for a possible drag), so the
    // browser reports the canvas as target. Look at what is under the pointer.
    const under = document.elementsFromPoint(e.clientX, e.clientY)
    if (under.some((el) => el.closest('.overlay'))) return
    const attr = (name: string) => under.map((el) => el.closest(`[${name}]`)?.getAttribute(name)).find(Boolean)
    const nodeId = attr('data-node')
    if (nodeId) return props.onEditNode(nodeId)
    const edgeId = attr('data-edge')
    if (edgeId) return props.onEditEdge(edgeId)
    props.onCreateAt(toWorld(vp, local(e)))
  }

  // Culling: only what intersects the visible world area (plus a margin).
  const view = visibleWorld(vp, CULL_MARGIN_PX)
  const visible = scene.order.filter((n) => !n.hidden && intersects(worldBounds(n), view))
  const selectedNodes = useMemo(() => new Set(selection.nodes), [selection.nodes])
  const selectedEdges = useMemo(() => new Set(selection.edges), [selection.edges])
  const z = vp.zoom
  const sheetStyle = scene.sheetStyle
  const sheetColor = sheetStyle.fill.type === 'solid' ? sheetStyle.fill.color : '#ffffffff'

  const spanOf = (a: Rect, b: Rect): Rect => {
    const x = Math.min(a.x, b.x)
    const y = Math.min(a.y, b.y)
    return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }
  }

  // Branch lines take the child's line style.
  const connectors: ReactNode[] = []
  for (const n of scene.order) {
    if (n.hidden || !n.node.parent) continue
    const parent = scene.nodes.get(n.node.parent)
    if (!parent || !intersects(spanOf(worldRect(parent), worldRect(n)), view)) continue
    const s = n.style
    const attach = attachPoints(screenRect(parent), screenRect(n), s.shape === 'underline')
    const width = Math.max(0.5, s.line_width * z)
    if (s.line_taper && s.line_shape !== 'orthogonal' && s.line_dash === 'solid') {
      connectors.push(<path key={n.id} d={taperedPath(attach, s.line_shape, width * 2.2, width * 0.8)} fill={css(s.line_color)} />)
    } else {
      connectors.push(
        <path
          key={n.id}
          d={linePath(attach, s.line_shape)}
          fill="none"
          stroke={css(s.line_color)}
          strokeWidth={width}
          strokeDasharray={dashArray(s.line_dash, width)}
          strokeLinecap="round"
          strokeLinejoin="round"
        />,
      )
    }
  }

  const edgeDefs: ReactNode[] = []
  const edges = Object.values(sheet.edges).flatMap((edge) => {
    const a = scene.nodes.get(edge.source)
    const b = scene.nodes.get(edge.target)
    const style = props.edgeStyles[edge.id] as Full | undefined
    if (!a || !b || a.hidden || b.hidden || !style) return []
    if (!intersects(spanOf(worldRect(a), worldRect(b)), view)) return []
    const sel = selectedEdges.has(edge.id)
    const color = sel ? 'var(--selection)' : css(style.line_color)
    const key = edge.id.replace(/[^a-zA-Z0-9]/g, '')
    const size = Math.max(4, style.arrow_size * z)
    const start = arrowMarker(`as${key}`, style.arrow_start, color, size, css(sheetColor), edgeDefs)
    const end = arrowMarker(`ae${key}`, style.arrow_end, color, size, css(sheetColor), edgeDefs)
    return [{ edge, style, sel, color, start, end, ...crossEdge(screenRect(a), screenRect(b), style.line_shape) }]
  })

  // Sheet background and grid from the theme.
  const bgDefs: ReactNode[] = []
  const background = paint(sheetStyle.fill, 'sheetbg', bgDefs)
  const step = gridStep(z, sheetStyle.grid_spacing)
  const phase = gridPhase(vp, step)
  const px = step * z
  const dotR = Math.min(1.4, Math.max(0.8, px / 24))
  const gridColor = css(sheetStyle.grid_color)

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
          {bgDefs}
          {sheetStyle.grid === 'dots' && (
            <pattern id="grid" width={px} height={px} x={phase.x - dotR} y={phase.y - dotR} patternUnits="userSpaceOnUse">
              <circle cx={dotR} cy={dotR} r={dotR} fill={gridColor} />
            </pattern>
          )}
          {sheetStyle.grid === 'lines' && (
            <pattern id="grid" width={px} height={px} x={phase.x} y={phase.y} patternUnits="userSpaceOnUse">
              <path d={`M0,0 H${px} M0,0 V${px}`} fill="none" stroke={gridColor} strokeWidth={1} />
            </pattern>
          )}
          {edgeDefs}
        </defs>
        <rect width={vp.width} height={vp.height} fill={background === 'none' ? '#ffffff' : background} />
        {sheetStyle.grid !== 'none' && <rect width={vp.width} height={vp.height} fill="url(#grid)" />}

        <g className="connectors">{connectors}</g>

        <g className="edges">
          {edges.map(({ edge, style, sel, color, start, end, d, mid }) => {
            const width = Math.max(0.5, style.line_width * z) * (sel ? 1.3 : 1)
            const font = cssFont(style.font_family, style.font_size, style.font_weight, style.italic)
            const labelW = measureWithCanvas(edge.label, font) * z
            const fs = style.font_size * z
            return (
              <g key={edge.id} data-edge={edge.id}>
                <path d={d} fill="none" stroke="transparent" strokeWidth={14} />
                <path
                  d={d}
                  fill="none"
                  stroke={color}
                  strokeWidth={width}
                  strokeDasharray={dashArray(style.line_dash, width)}
                  strokeLinecap="round"
                  markerStart={start}
                  markerEnd={end}
                />
                {edge.label && fs >= 4 && (
                  <g transform={`translate(${mid.x},${mid.y})`}>
                    <rect
                      x={-labelW / 2 - fs * 0.6}
                      y={-fs * 0.85}
                      width={labelW + fs * 1.2}
                      height={fs * 1.7}
                      rx={fs * 0.85}
                      fill={css(style.text_background)}
                      stroke={sel ? 'var(--selection)' : 'none'}
                    />
                    <text
                      textAnchor="middle"
                      y={fs * 0.35}
                      fontSize={fs}
                      fontWeight={style.font_weight}
                      fontStyle={style.italic ? 'italic' : undefined}
                      fill={css(style.text_color)}
                      fontFamily={fontStack(style.font_family)}
                    >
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
                zoom={z}
                selected={selectedNodes.has(n.id)}
                dropTarget={dropTarget === n.id}
                hovered={hovered === n.id}
                childSide={childSide}
                editing={props.editingId === n.id}
                sheetColor={sheetColor}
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

/** Marker for an arrow head; returns the `url(#…)` reference or undefined for none. */
function arrowMarker(id: string, kind: ArrowHead, color: string, size: number, background: string, defs: ReactNode[]) {
  if (kind === 'none') return undefined
  const open = kind.endsWith('_open')
  const fill = open ? background : color
  const shape = {
    triangle: <path d="M0,0 L10,5 L0,10 z" fill={fill} />,
    triangle_open: <path d="M1,1 L9,5 L1,9 z" fill={fill} stroke={color} strokeWidth={1.4} />,
    vee: <path d="M1,1 L9,5 L1,9" fill="none" stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />,
    diamond: <path d="M0,5 L5,0.5 L10,5 L5,9.5 z" fill={fill} />,
    diamond_open: <path d="M1,5 L5,1.5 L9,5 L5,8.5 z" fill={fill} stroke={color} strokeWidth={1.3} />,
    circle: <circle cx={5} cy={5} r={4} fill={fill} />,
    circle_open: <circle cx={5} cy={5} r={3.6} fill={fill} stroke={color} strokeWidth={1.3} />,
    bar: <path d="M7,0 V10" stroke={color} strokeWidth={1.8} />,
  }[kind]
  const refX = kind.startsWith('diamond') ? 10 : kind === 'bar' ? 7 : 9
  defs.push(
    <marker
      key={id}
      id={id}
      viewBox="0 0 10 10"
      refX={refX}
      refY={5}
      markerWidth={size}
      markerHeight={size}
      markerUnits="userSpaceOnUse"
      orient="auto-start-reverse"
    >
      {shape}
    </marker>,
  )
  return `url(#${id})`
}
