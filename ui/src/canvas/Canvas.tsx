import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import type { ReactNode } from 'react'
import type { Anchor } from '../generated/Anchor'
import type { ArrowHead } from '../generated/ArrowHead'
import type { LayoutKind } from '../generated/LayoutKind'
import type { Point } from '../generated/Point'
import type { Sheet } from '../generated/Sheet'
import type { Style } from '../generated/Style'
import { css, dashArray } from './color'
import { cssFont, fontStack } from './fonts'
import { ANCHORS, anchoredEdge, anchorPoint, attachPoints, boneX, center, dropTargetAt, fishBone, linePath, nearestAnchor, radialLine, routePath, segments, snapBox, taperedPath, type AnchorKind, type Guide } from './geometry'
import { NodeView } from './NodeView'
import { softBlur, strokeBase, StrokeDefs, StrokeLayer, strokeTransform, textureFilter } from './StrokeLayer'
import { t } from '../i18n'
import { apply, cornerScale, IDENTITY, reshape, rotateAbout, scaleAbout, type Affine } from '../draw/transform'
import type { StrokeShape } from '../generated/StrokeShape'
import { HOLD_DRIFT, HOLD_MS, OneEuro, predict, stabilizer, tiltOf, withTilt, writes, type Stabilizer } from '../draw/ink'
import { finishStroke, hasPressure, hitStroke, LOOKS, outline, simulatedPressure, strokeBounds, strokeOpacity, type NibShape } from '../draw/strokes'
import { tipFor } from '../draw/ink'
import type { Stroke } from '../generated/Stroke'
import { editableStrokes, layersOf, strokesByLayer } from '../draw/layers'
import { cutStroke, inLasso, type Piece } from '../draw/erase'
import type { StrokeTool } from '../generated/StrokeTool'
import { paint } from './paint'
import { measureWithCanvas } from './text'
import { EMPTY_SELECTION, type Selection } from './selection'
import { sideOf } from './navigation'
import type { Mastery } from '../generated/Mastery'
import { MIN_SIZE, nodeBounds, nodeRect, withContained, withDescendants, topmost, type Full, type Scene, type SceneNode } from './scene'
import {
  gridPhase,
  gridStep,
  intersects,
  panBy,
  toScreen,
  toWorld,
  visibleWorld,
  zoomAt,
  unionRects,
  type Rect,
  type Vec,
  type Viewport,
} from './viewport'


interface Props {
  sheet: Sheet
  scene: Scene
  /** Resolved cross-link styles by edge id. */
  edgeStyles: Record<string, Style>
  layout: LayoutKind
  /** Routes for orthogonal cross-links (world coordinates), by edge id. */
  routes: Record<string, Point[]>
  /** Resolved frame styles by frame id. */
  frameStyles: Record<string, Style>
  /** Search filter: `hide` shows only `keep`, `dim` fades everything outside `matches`. */
  filter: { mode: 'dim' | 'hide'; matches: Set<string>; keep: Set<string> } | null
  /** Frame whose title is being edited. */
  editingFrame: string | null
  onEditFrame: (id: string | null) => void
  onFrameTitle: (id: string, title: string) => void
  /** A badge or picture on a topic was clicked: show that part of the details. */
  onOpenDetails: (node: string, section: string) => void
  /** The end of a line was dragged to an empty place. */
  onStretch?: (edge: string, end: 'source' | 'target', world: Vec) => void
  /** The task symbol of a topic was clicked. */
  onToggleTask?: (node: string) => void
  /** A table cell was double-clicked. */
  onEditCell?: (node: string, row: number, column: number) => void
  /** Right click; `node` is set when it was on a topic. */
  onContextMenu: (at: { x: number; y: number; node: string | null; frame?: string | null; world: Vec }) => void
  /** Files dropped on a topic (`node`) or on empty canvas (`world`). */
  onDropFiles: (files: File[], node: string | null, world: Vec) => void
  /** A line drawn from an anchor; `target` is null when released on empty canvas. */
  onConnect: (source: string, sourceAnchor: Anchor, target: string | null, targetAnchor: Anchor | null, world: Vec) => void
  /** An end of a selected line was dragged to another topic or anchor. */
  onReconnect: (edge: string, end: 'source' | 'target', node: string, anchor: Anchor | null) => void
  viewport: Viewport
  onViewport: (vp: Viewport) => void
  selection: Selection
  onSelection: (s: Selection) => void
  /** Space held: left-drag pans instead of selecting. */
  panMode: boolean
  editingId: string | null
  onEditNode: (id: string) => void
  onEditEdge: (id: string) => void
  /** `ids` are the dragged topics (without descendants); `parent` is the drop target, if any. */
  onMove: (moves: { node: string; position: Vec }[], ids: string[], parent: string | null) => void
  /** What dropping the dragged topics on a topic would do, in words; shown at the pointer. */
  dropHint?: (target: string, ids: string[]) => string | null
  onToggleCollapse: (id: string) => void
  onCreateAt: (world: Vec) => void
  children?: React.ReactNode
  /** A fixed-size element was resized by its corner handle (new size and centre). */
  onResize?: (node: string, size: Vec, position: Vec) => void
  /** How well each topic is known (learning), shown as a coloured dot. */
  mastery?: Partial<Record<string, Mastery>>
  /** Elements and lines that rule hints refer to. */
  /** Rule hints per element: the text is shown as a tooltip on the warning mark. */
  problems?: Map<string, string>
  /** Topics glide to new positions (after a re-arrangement) instead of jumping. */
  animate?: boolean
  /** Drawing for a file: no grid, optionally no background. */
  forExport?: { transparent: boolean }
  /** Drawing mode: the pointer draws with this pen, erases, or picks strokes, instead of selecting topics. */
  draw?: Pen | 'eraser' | 'select' | null
  /** Set while the layer to draw on is hidden or locked: called instead of drawing. */
  onDrawRefused?: (() => void) | null
  selectedStrokes?: string[]
  onSelectStrokes?: (ids: string[]) => void
  /** Time machine: the sheet is only looked at; the pointer pans, nothing changes. */
  readOnly?: boolean
  /** Time machine comparison: topics that are new, changed or moved since the state compared with. */
  marks?: Map<string, 'added' | 'changed' | 'moved'>
  /** Topics that were there in the state compared with and are gone now. */
  ghosts?: { id: string; rect: Rect; text: string }[]
  /** Where the pointer is over the canvas (sheet and window coordinates), or null when it left. */
  onPointerAt?: (at: { world: Vec; client: Vec } | null) => void
  /** A board tool in hand: the next click or drag on the canvas places that kind of object. */
  place?: 'sticky' | 'text' | 'shape' | 'frame' | 'connect' | null
  /** A board object was placed: a click (`rect` has no size) or a rectangle drawn out, in sheet coordinates. */
  onPlace?: (kind: 'sticky' | 'text' | 'shape' | 'frame', rect: Rect, click: boolean) => void
  /** The selected strokes were scaled or turned: their new shapes. */
  onReshapeStrokes?: (shapes: StrokeShape[]) => void
  /** The selected strokes were dragged to new places. */
  onMoveStrokes?: (moves: { stroke: string; origin: Vec }[]) => void
  /** A stroke was drawn: where it lies and its points relative to that (flat triples x, y, pressure). */
  onStroke?: (path: { origin: Vec; points: number[]; nib?: NibShape | null }) => void
  /** The eraser went over these strokes. */
  /** What the eraser left of the strokes it went over; an empty list removes the stroke. */
  onErase?: (changes: { id: string; pieces: Piece[] }[]) => void
  /** Size and mode of the eraser. */
  eraser?: { size: number; whole: boolean }
  /** Strokes drawn but not yet confirmed by the core. */
  pendingStrokes?: Stroke[]
  /** How much the hand is calmed while drawing. */
  stabilizer?: Stabilizer
  /** Writing that starts on a topic goes to the topic (pages take every tool). */
  intoTopics?: boolean
  /** Resting the pen at the end of a stroke straightens it. */
  holdShapes?: boolean
  /** A stroke written on a topic: its points in sheet coordinates (origin + flat triples). */
  onInk?: (node: string, path: { origin: Vec; points: number[]; nib?: NibShape | null }) => void
  /** Asks the core for the straight version of a held stroke (sheet coordinates). */
  onStraighten?: (world: number[]) => Promise<number[] | null>
  /** Handwriting written on topics but not yet confirmed by the core (origins relative to the topic). */
  pendingInk?: { node: string; stroke: Stroke }[]
  /** The part of a page the zoom writing window shows (sheet coordinates). */
  zoomBox?: Rect | null
}

export interface Pen {
  tool: StrokeTool
  color: string
  width: number
  opacity: number
  /** Oval or flat tip, or null for the round one. */
  nib: NibShape | null
  /** The tip turns with the pen (where the device reports its rotation). */
  nibFollows: boolean
}

type Interaction =
  // A pan is reckoned from where it began: several moves may arrive before the view is drawn again.
  | { kind: 'pan'; origin: Vec; from: Viewport; pointer: number; /** A right-button drag: where it began; a release without moving opens the menu there. */ menu?: { x: number; y: number; moved: boolean } }
  | { kind: 'connect'; source: string; anchor: Anchor; pointer: number }
  | { kind: 'reconnect'; edge: string; end: 'source' | 'target'; pointer: number }
  | { kind: 'resize'; node: string; pointer: number }
  | { kind: 'drag'; start: Vec; pointer: number; ids: string[]; moving: Set<string>; active: boolean }
  | { kind: 'marquee'; start: Vec; pointer: number; additive: boolean; base: Selection }
  /** `world`: the path so far in sheet coordinates (flat triples x, y, pressure). */
  | {
      kind: 'draw'
      pointer: number
      world: number[]
      last: Vec
      pressure: number
      frame: number
      /** The topic the writing goes to, or null for the sheet. */
      target: string | null
      /** Calms the hand (screen coordinates), or null. */
      calm: { x: OneEuro; y: OneEuro } | null
      /** Where the pen will be in a moment (preview only, sheet coordinates). */
      ahead: number[]
      /** Resting timer for straightening, where the rest began, and whether it happened. */
      hold: number
      holdAt: Vec
      snapped: boolean
      /** Length drawn on screen so far. */
      length: number
      /** The tip of this stroke (turned with the pen when it follows). */
      nib: NibShape | null
    }
  /** `last`: where the eraser was at the previous event (sheet coordinates). */
  | { kind: 'erase'; pointer: number; last: Vec }
  | { kind: 'stroke-drag'; pointer: number; start: Vec; ids: string[]; active: boolean }
  /** A corner of the selected strokes is dragged: `anchor` (the opposite corner) stays, sheet coordinates. */
  | { kind: 'stroke-scale'; pointer: number; anchor: Vec; from: Vec }
  /** The selected strokes are turned about `center`; `start` is the pointer's first angle. */
  | { kind: 'stroke-rotate'; pointer: number; center: Vec; start: number }
  /** A board object being placed: a click or a rectangle drawn out from `start` (screen). */
  | { kind: 'place'; pointer: number; start: Vec }
  /** Freehand lasso around strokes: its points on screen. */
  | { kind: 'lasso'; pointer: number; points: Vec[]; base: string[]; frame: number }

const DRAG_THRESHOLD = 4
const NO_IDS: ReadonlySet<string> = new Set()
const CULL_MARGIN_PX = 240
/** From this many topics in view, pan and zoom move the finished drawing instead of re-drawing per event. */
const HEAVY_VIEW = 600
/** The same for strokes in view; a stroke with a texture counts 25 times. */
const HEAVY_STROKES = 250
/** Must match STACK_INDENT in crates/layout/src/arrange.rs. */
const STACK_INDENT = 22

export function Canvas(props: Props) {
  const { sheet, scene, viewport: vp, onViewport, selection, onSelection } = props
  const containerRef = useRef<HTMLDivElement>(null)
  const interaction = useRef<Interaction | null>(null)
  const [dragOffset, setDragOffset] = useState<{ ids: Set<string>; dx: number; dy: number } | null>(null)
  const [dropTarget, setDropTarget] = useState<string | null>(null)
  const dropSign = useRef<HTMLDivElement>(null)
  const [marquee, setMarquee] = useState<Rect | null>(null)
  const [resizeBox, setResizeBox] = useState<Rect | null>(null)
  const [hovered, setHovered] = useState<string | null>(null)
  const [panning, setPanning] = useState(false)
  /** Line being drawn from an anchor (screen coordinates) and what it would connect to. */
  const [draft, setDraft] = useState<{ from: Vec; to: Vec; target: { node: string; anchor: AnchorKind | null } | null } | null>(null)
  const [guides, setGuides] = useState<Guide[]>([])
  /** Strokes the eraser has touched in the current gesture. */
  const [erasing, setErasing] = useState<Set<string>>(new Set())
  /** What partial erasing has left so far of the strokes it touched. */
  const cutsRef = useRef(new Map<string, Stroke[]>())
  const [cuts, setCuts] = useState<Map<string, Stroke[]>>(new Map())
  const cutSerial = useRef(0)
  /** Where the eraser circle is drawn (screen), while erasing. */
  const [eraserAt, setEraserAt] = useState<Vec | null>(null)
  const [lasso, setLasso] = useState<Vec[] | null>(null)
  /** The rectangle of a board object being drawn out (screen). */
  const [placeRect, setPlaceRect] = useState<Rect | null>(null)
  /** How far the selected strokes are being dragged (sheet units). */
  const [strokeOffset, setStrokeOffset] = useState<{ dx: number; dy: number } | null>(null)
  /** Scaling or turning of the selected strokes in progress (sheet coordinates). */
  const [strokeXform, setStrokeXform] = useState<Affine | null>(null)
  const previewRef = useRef<SVGPathElement>(null)
  /** Once a pen has drawn, fingers move the canvas instead of drawing (palm rejection). */
  const penSeen = useRef(false)

  // Latest props for native listeners registered once.
  const latest = useRef({ vp, onViewport })
  useLayoutEffect(() => {
    latest.current = { vp, onViewport }
  })

  // With very many topics in view, re-drawing for every wheel or pan event is
  // too slow. Then the finished drawing is moved as a whole (a cheap CSS
  // transform) and drawn anew once the gesture pauses.
  const svgRef = useRef<SVGSVGElement>(null)
  const heavy = useRef(false)
  const pending = useRef<{ vp: Viewport; timer: ReturnType<typeof setTimeout> } | null>(null)
  const flushView = () => {
    const p = pending.current
    if (!p) return
    clearTimeout(p.timer)
    latest.current.onViewport(p.vp)
  }
  const moveView = (change: (vp: Viewport) => Viewport) => {
    const drawn = latest.current.vp
    const next = change(pending.current?.vp ?? drawn)
    if (!heavy.current || !svgRef.current) return latest.current.onViewport(next)
    if (pending.current) clearTimeout(pending.current.timer)
    pending.current = { vp: next, timer: setTimeout(flushView, 90) }
    const k = next.zoom / drawn.zoom
    const a = toScreen(next, { x: drawn.cx, y: drawn.cy })
    const b = toScreen(drawn, { x: drawn.cx, y: drawn.cy })
    svgRef.current.style.transformOrigin = '0 0'
    svgRef.current.style.transform = `translate(${a.x - k * b.x}px, ${a.y - k * b.y}px) scale(${k})`
  }
  const moveViewRef = useRef(moveView)
  useLayoutEffect(() => {
    moveViewRef.current = moveView
  })
  useLayoutEffect(() => {
    // The new drawing is in place: drop the temporary shift.
    if (pending.current) clearTimeout(pending.current.timer)
    pending.current = null
    if (svgRef.current) svgRef.current.style.transform = ''
  }, [vp])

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
      const scale = e.deltaMode === 1 ? 16 : 1
      if (e.ctrlKey || e.metaKey) {
        const at = local(e)
        const factor = Math.exp(-e.deltaY * scale * 0.01)
        moveViewRef.current((vp) => zoomAt(vp, at, factor))
      } else {
        const dx = e.shiftKey && e.deltaX === 0 ? e.deltaY : e.deltaX
        const dy = e.shiftKey && e.deltaX === 0 ? 0 : e.deltaY
        moveViewRef.current((vp) => panBy(vp, -dx * scale, -dy * scale))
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
      const at = local(g)
      const factor = g.scale / gestureScale
      moveViewRef.current((vp) => zoomAt(vp, at, factor))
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

  const filter = props.filter
  /** Not drawn: below a collapsed topic, or filtered out. */
  const isHidden = (n: SceneNode) => n.hidden || (filter?.mode === 'hide' && !filter.keep.has(n.id))

  /** World box of `node` with its bottom-right corner at screen point `p` (top-left stays). */
  const resized = (node: string, p: Vec): Rect | null => {
    const n = scene.nodes.get(node)
    if (!n) return null
    const r = nodeRect(n)
    const q = toWorld(vp, p)
    const g = scene.sheetStyle.snap_to_grid ? scene.sheetStyle.grid_spacing : 1
    const snap = (v: number) => Math.round(v / g) * g
    // Diagram elements may get small (an event is 36 wide); a topic with a picture needs room for it.
    const min = n.node.kind ? { x: 16, y: 16 } : MIN_SIZE
    return { x: r.x, y: r.y, w: Math.max(min.x, snap(q.x - r.x)), h: Math.max(min.y, snap(q.y - r.y)) }
  }

  const nodeAt = (world: Vec, exclude: Set<string>): string | null => {
    for (let i = scene.order.length - 1; i >= 0; i--) {
      const n = scene.order[i]
      if (isHidden(n) || exclude.has(n.id)) continue
      const r = nodeBounds(n)
      if (world.x >= r.x && world.x <= r.x + r.w && world.y >= r.y && world.y <= r.y + r.h) return n.id
    }
    return null
  }

  /** When the right button was last pressed or released on the canvas. */
  const rightAt = useRef(0)

  const openMenu = (x: number, y: number) => {
    if (props.readOnly) return
    const under = document.elementsFromPoint(x, y)
    const node = under.map((el) => el.closest('[data-node]')?.getAttribute('data-node')).find(Boolean) ?? null
    const rect = containerRef.current!.getBoundingClientRect()
    // A frame under the pointer: its title, or the free room inside it (the innermost one when frames nest).
    const title = under.map((el) => el.closest('[data-frame]')?.getAttribute('data-frame')).find(Boolean) ?? null
    const p = { x: x - rect.left, y: y - rect.top }
    const around = frames.filter(({ screen }) => p.x >= screen.x && p.x <= screen.x + screen.w && p.y >= screen.y && p.y <= screen.y + screen.h).sort((a, b) => a.screen.w * a.screen.h - b.screen.w * b.screen.h)[0]
    const frame = node ? null : (title ?? around?.f.id ?? null)
    props.onContextMenu({ x, y, node, frame, world: toWorld(vp, p) })
  }

  const onPointerDown = (e: ReactPointerEvent) => {
    // Positions are computed from the drawn view: finish a pending shift first.
    if (pending.current) return flushView()
    const target = e.target as Element
    if (target.closest('.overlay')) return
    const p = local(e)
    containerRef.current!.focus({ preventScroll: true })

    // The right button drags the view like a hand; released without moving it opens the menu (see `finish`).
    if (e.button === 2 && !e.ctrlKey) {
      rightAt.current = e.timeStamp
      interaction.current = { kind: 'pan', origin: p, from: vp, pointer: e.pointerId, menu: { x: e.clientX, y: e.clientY, moved: false } }
      ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
      return
    }
    if (props.readOnly) {
      if (e.button !== 0 && e.button !== 1) return
      e.preventDefault()
      interaction.current = { kind: 'pan', origin: p, from: vp, pointer: e.pointerId }
      setPanning(true)
      ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
      return
    }
    if (e.button === 1 || (e.button === 0 && props.panMode)) {
      e.preventDefault()
      interaction.current = { kind: 'pan', origin: p, from: vp, pointer: e.pointerId }
      setPanning(true)
      ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
      return
    }
    if (e.button !== 0) return

    // Board tools: a sticky note, text, shape or frame is placed by a click or drawn out; a connection starts on an object.
    if (props.place && !props.draw && e.button === 0) {
      e.preventDefault()
      ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
      if (props.place === 'connect') {
        const id = target.closest('[data-node]')?.getAttribute('data-node')
        const n = id ? scene.nodes.get(id) : undefined
        if (n) {
          const anchor = nearestAnchor(screenRect(n), p, Infinity) ?? 'right'
          interaction.current = { kind: 'connect', source: n.id, anchor, pointer: e.pointerId }
          setDraft({ from: anchorPoint(screenRect(n), anchor), to: p, target: null })
        }
        return
      }
      interaction.current = { kind: 'place', pointer: e.pointerId, start: p }
      setPlaceRect({ x: p.x, y: p.y, w: 0, h: 0 })
      return
    }
    if (props.draw) {
      if (e.pointerType === 'pen') penSeen.current = true
      ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
      if (e.pointerType === 'touch' && penSeen.current) {
        interaction.current = { kind: 'pan', origin: p, from: vp, pointer: e.pointerId }
        setPanning(true)
        return
      }
      e.preventDefault()
      // A page's grip and corner work with every tool: the page can be moved and resized while writing.
      const pageResize = target.closest('[data-resize]')?.getAttribute('data-resize')
      if (pageResize && sheet.nodes[pageResize]?.page) {
        interaction.current = { kind: 'resize', node: pageResize, pointer: e.pointerId }
        return
      }
      const grip = target.closest('[data-grip]')?.getAttribute('data-grip')
      if (grip && sheet.nodes[grip]) {
        onSelection({ nodes: [grip], edges: [], frames: [] })
        const ids = topmost(sheet, [grip])
        interaction.current = { kind: 'drag', start: p, pointer: e.pointerId, ids, moving: withContained(scene, withDescendants(sheet, ids)), active: false }
        return
      }
      if (props.draw === 'select') {
        // The handles of the selection: a corner scales, the knob above turns.
        const corner = target.closest('[data-stroke-scale]')?.getAttribute('data-stroke-scale')
        const box = selectedBox()
        if (corner !== null && corner !== undefined && box) {
          const c = boxCorners(box)
          const i = Number(corner)
          interaction.current = { kind: 'stroke-scale', pointer: e.pointerId, anchor: c[(i + 2) % 4], from: c[i] }
          return
        }
        if (target.closest('[data-stroke-rotate]') && box) {
          const center = { x: box.x + box.w / 2, y: box.y + box.h / 2 }
          const w = toWorld(vp, p)
          interaction.current = { kind: 'stroke-rotate', pointer: e.pointerId, center, start: Math.atan2(w.y - center.y, w.x - center.x) }
          return
        }
        const additive = e.shiftKey || e.metaKey || e.ctrlKey
        const current = props.selectedStrokes ?? []
        const hit = strokeAt(toWorld(vp, p))
        setStrokeOffset(null)
        if (hit) {
          let ids = current
          if (additive) ids = current.includes(hit) ? current.filter((id) => id !== hit) : [...current, hit]
          else if (!current.includes(hit)) ids = [hit]
          if (ids !== current) props.onSelectStrokes?.(ids)
          if (ids.includes(hit)) interaction.current = { kind: 'stroke-drag', pointer: e.pointerId, start: p, ids, active: false }
        } else {
          interaction.current = { kind: 'lasso', pointer: e.pointerId, points: [p], base: additive ? current : [], frame: 0 }
          if (!additive && current.length) props.onSelectStrokes?.([])
        }
        return
      }
      if (props.draw !== 'eraser' && props.onDrawRefused) return props.onDrawRefused()
      if (props.draw === 'eraser') {
        const w = toWorld(vp, p)
        interaction.current = { kind: 'erase', pointer: e.pointerId, last: w }
        eraseAt(w, w)
      } else {
        const it: Extract<Interaction, { kind: 'draw' }> = {
          kind: 'draw',
          pointer: e.pointerId,
          world: [],
          last: p,
          pressure: 0.45,
          frame: 0,
          target: writeTarget(p),
          calm: stabilizer(props.stabilizer ?? 'light'),
          ahead: [],
          hold: 0,
          holdAt: p,
          snapped: false,
          length: 0,
          nib: tipFor(props.draw, e.nativeEvent),
        }
        interaction.current = it
        addPoint(it, e.nativeEvent)
        showPreview(it)
        armHold(it, p)
      }
      return
    }

    const resizeId = target.closest('[data-resize]')?.getAttribute('data-resize')
    if (resizeId) {
      interaction.current = { kind: 'resize', node: resizeId, pointer: e.pointerId }
      ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
      return
    }
    const anchorAttr = target.closest('[data-anchor]')?.getAttribute('data-anchor')
    if (anchorAttr) {
      const [source, anchor] = anchorAttr.split('|') as [string, Anchor]
      const n = scene.nodes.get(source)
      if (n) {
        interaction.current = { kind: 'connect', source, anchor, pointer: e.pointerId }
        setDraft({ from: anchorPoint(screenRect(n), anchor), to: p, target: null })
        ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
      }
      return
    }
    const endAttr = target.closest('[data-edge-end]')?.getAttribute('data-edge-end')
    if (endAttr) {
      const [edge, end] = endAttr.split('|') as [string, 'source' | 'target']
      const ed = sheet.edges[edge]
      const other = ed && scene.nodes.get(end === 'source' ? ed.target : ed.source)
      if (other) {
        interaction.current = { kind: 'reconnect', edge, end, pointer: e.pointerId }
        setDraft({ from: center(screenRect(other)), to: p, target: null })
        ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
      }
      return
    }

    const toggle = target.closest('[data-toggle]')?.getAttribute('data-toggle')
    if (toggle) {
      props.onToggleCollapse(toggle)
      return
    }

    const nodeId = target.closest('[data-node]')?.getAttribute('data-node')
    const edgeId = target.closest('[data-edge]')?.getAttribute('data-edge')
    const additive = e.shiftKey || e.metaKey || e.ctrlKey

    const badge = target.closest('[data-badge]')?.getAttribute('data-badge')
    if (nodeId && badge && !additive) {
      onSelection({ nodes: [nodeId], edges: [], frames: [] })
      // The check mark is a switch; the other symbols lead to their details.
      if (badge === 'check' && props.onToggleTask) props.onToggleTask(nodeId)
      else props.onOpenDetails(nodeId, badge)
      return
    }

    if (nodeId) {
      let nodes = selection.nodes
      if (additive) {
        nodes = nodes.includes(nodeId) ? nodes.filter((id) => id !== nodeId) : [...nodes, nodeId]
        onSelection({ nodes, edges: selection.edges, frames: [] })
      } else if (!nodes.includes(nodeId)) {
        nodes = [nodeId]
        onSelection({ nodes, edges: [], frames: [] })
      } else {
        // Keep the multi-selection for dragging, but move focus to this node.
        nodes = [...nodes.filter((id) => id !== nodeId), nodeId]
        onSelection({ nodes, edges: selection.edges, frames: [] })
      }
      if (nodes.includes(nodeId)) {
        const ids = topmost(sheet, nodes)
        interaction.current = {
          kind: 'drag',
          start: p,
          pointer: e.pointerId,
          ids,
          moving: withContained(scene, withDescendants(sheet, ids)),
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
      onSelection({ nodes: additive ? selection.nodes : [], edges, frames: [] })
      return
    }

    const frameId = target.closest('[data-frame]')?.getAttribute('data-frame')
    if (frameId) {
      const frames = additive
        ? selection.frames.includes(frameId)
          ? selection.frames.filter((id) => id !== frameId)
          : [...selection.frames, frameId]
        : [frameId]
      onSelection({ nodes: additive ? selection.nodes : [], edges: additive ? selection.edges : [], frames })
      return
    }

    // Empty canvas: rubber-band selection.
    interaction.current = { kind: 'marquee', start: p, pointer: e.pointerId, additive, base: additive ? selection : EMPTY_SELECTION }
    if (!additive) onSelection(EMPTY_SELECTION)
    ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
  }

  /**
   * The topic a stroke starting at screen point `p` is written on: a page
   * takes every tool, an ordinary topic only the writing tools (marker and
   * airbrush highlight on the sheet). Null when writing goes to the sheet.
   */
  const writeTarget = (p: Vec): string | null => {
    const pen = props.draw
    if (!props.intoTopics || !pen || typeof pen !== 'object' || contentOff) return null
    for (let i = visible.length - 1; i >= 0; i--) {
      const n = visible[i]
      const r = screenRect(n)
      if (p.x < r.x || p.y < r.y || p.x > r.x + r.w || p.y > r.y + r.h) continue
      return n.node.page || writes(pen.tool) ? n.id : null
    }
    return null
  }
  /** (Re)starts the resting timer: a pen that rests at the end of a long enough stroke straightens it. */
  const armHold = (it: Extract<Interaction, { kind: 'draw' }>, p: Vec) => {
    clearTimeout(it.hold)
    it.holdAt = p
    if (!props.holdShapes || !props.onStraighten || it.snapped) return
    it.hold = window.setTimeout(() => {
      if (interaction.current !== it || it.snapped || it.length < 24) return
      void props.onStraighten?.(it.world.slice()).then((pts) => {
        if (!pts || interaction.current !== it) return
        it.world = pts
        it.snapped = true
        showPreview(it)
      })
    }, HOLD_MS)
  }

  /** Adds the position of a pointer event to the stroke being drawn. */
  const addPoint = (it: Extract<Interaction, { kind: 'draw' }>, ev: PointerEvent) => {
    const pen = props.draw
    if (!pen || typeof pen !== 'object') return
    if (it.snapped) return
    const raw = local(ev)
    // The stabilizer works on screen positions, so it calms the same at every zoom.
    const s = it.calm ? { x: it.calm.x.filter(raw.x, ev.timeStamp), y: it.calm.y.filter(raw.y, ev.timeStamp) } : raw
    const dist = Math.hypot(s.x - it.last.x, s.y - it.last.y)
    if (it.world.length && dist < 0.5) return
    // Without a pressure signal the speed stands in for it: fast is light.
    const pressure = hasPressure(ev.pointerType, ev.pressure) ? Math.max(0.02, Math.min(1, ev.pressure)) : simulatedPressure(it.pressure, dist)
    it.pressure = withTilt(pen.tool, pressure, tiltOf(ev))
    it.length += it.world.length ? dist : 0
    it.last = s
    const w = toWorld(vp, s)
    it.world.push(w.x, w.y, it.pressure)
  }
  /** Draws the stroke in progress straight into the page, without a render per pointer event. */
  const showPreview = (it: Extract<Interaction, { kind: 'draw' }>) => {
    const pen = props.draw
    const el = previewRef.current
    if (!el || !pen || typeof pen !== 'object') return
    const base = strokeBase(vp)
    // The look ahead closes the gap between the line and the tip; the stored stroke never has it.
    const rel = it.snapped ? it.world.slice() : it.world.concat(it.ahead)
    for (let i = 0; i < rel.length; i += 3) {
      rel[i] -= base.x
      rel[i + 1] -= base.y
    }
    el.setAttribute('d', outline(rel, pen.tool, pen.width, false, [false, false], it.nib))
    el.setAttribute('fill-opacity', String(strokeOpacity({ tool: pen.tool, opacity: pen.opacity, points: rel })))
  }
  /** The eraser went from `from` to `to` (sheet coordinates). */
  const eraseAt = (from: Vec, to: Vec) => {
    const eraser = props.eraser ?? { size: 16, whole: false }
    const radius = eraser.size / 2 / vp.zoom
    if (eraser.whole) {
      const hit = erasable.filter((s) => !erasing.has(s.id) && (hitStroke(s, to, radius) || hitStroke(s, { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }, radius)))
      if (hit.length) setErasing((old) => new Set([...old, ...hit.map((s) => s.id)]))
      return
    }
    const area = { x: Math.min(from.x, to.x) - radius, y: Math.min(from.y, to.y) - radius, w: Math.abs(to.x - from.x) + 2 * radius, h: Math.abs(to.y - from.y) + 2 * radius }
    const path = from.x === to.x && from.y === to.y ? [to] : [from, to]
    const tolerance = 0.25 / vp.zoom
    let changed = false
    for (const s of erasable) {
      const current = cutsRef.current.get(s.id) ?? [s]
      if (!current.length) continue
      let next: Stroke[] | null = null
      for (const [k, part] of current.entries()) {
        const b = strokeBounds(part)
        const pieces = intersects(b, area) ? cutStroke(part, path, radius, tolerance) : null
        if (!pieces && !next) continue
        next ??= current.slice(0, k)
        if (!pieces) next.push(part)
        else for (const piece of pieces) next.push({ ...part, id: `${s.id}~${++cutSerial.current}`, points: piece.points, cut_ends: piece.cut })
      }
      if (next) {
        cutsRef.current.set(s.id, next)
        changed = true
      }
    }
    if (changed) setCuts(new Map(cutsRef.current))
  }
  /** Strokes caught by the lasso drawn so far. */
  const lassoHits = (it: Extract<Interaction, { kind: 'lasso' }>) => {
    const poly = it.points.map((q) => toWorld(vp, q))
    const xs = poly.map((q) => q.x)
    const ys = poly.map((q) => q.y)
    const box = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }
    const hits = editable.filter((s) => intersects(strokeBounds(s), box) && inLasso(s, poly)).map((s) => s.id)
    return [...new Set([...it.base, ...hits])]
  }
  /** The topmost stroke at a place that can be picked. */
  /** The box around the selected strokes (sheet coordinates), with a drag in progress. */
  const selectedBox = (): Rect | null => {
    const ids = props.selectedStrokes
    if (!ids?.length) return null
    let box: Rect | null = null
    for (const s of sheet.strokes) if (ids.includes(s.id)) box = box ? unionRects([box, strokeBounds(s)]) : strokeBounds(s)
    if (box && strokeOffset) box = { ...box, x: box.x + strokeOffset.dx, y: box.y + strokeOffset.dy }
    return box
  }
  const strokeAt = (w: Vec): string | null => {
    const open = new Set(editable.map((s) => s.id))
    for (let i = layers.length - 1; i >= 0; i--) {
      const list = byLayer.get(layers[i].id) ?? []
      for (let k = list.length - 1; k >= 0; k--) if (open.has(list[k].id) && hitStroke(list[k], w, 6 / vp.zoom)) return list[k].id
    }
    return null
  }

  const onPointerMove = (e: ReactPointerEvent) => {
    const it = interaction.current
    const p = local(e)
    props.onPointerAt?.({ world: toWorld(vp, p), client: { x: e.clientX, y: e.clientY } })
    if (!it && props.draw === 'eraser' && e.pointerType !== 'touch') setEraserAt(p)
    if (!it) {
      const el = e.target as Element
      const id = el.closest('[data-node]')?.getAttribute('data-node') ?? el.closest('[data-anchor-host]')?.getAttribute('data-anchor-host') ?? null
      if (id !== hovered) setHovered(id)
      return
    }
    if (it.pointer !== e.pointerId) return

    if (it.kind === 'draw') {
      // The system reports more positions than it sends events; all of them shape the stroke.
      const events = e.nativeEvent.getCoalescedEvents?.() ?? []
      for (const ev of events.length ? events : [e.nativeEvent]) addPoint(it, ev)
      // Where the pen goes next: the system's own guess where there is one (Chromium, WebView2), else the last step continued.
      const guessed = e.nativeEvent.getPredictedEvents?.() ?? []
      const last = guessed[guessed.length - 1]
      if (last) {
        const w = toWorld(vp, local(last))
        it.ahead = [w.x, w.y, it.pressure]
      } else {
        it.ahead = predict(it.world, 14 / vp.zoom)
      }
      if (Math.hypot(p.x - it.holdAt.x, p.y - it.holdAt.y) > HOLD_DRIFT) armHold(it, p)
      if (!it.frame) {
        it.frame = requestAnimationFrame(() => {
          it.frame = 0
          if (interaction.current === it) showPreview(it)
        })
      }
      return
    }
    if (it.kind === 'erase') {
      const w = toWorld(vp, p)
      eraseAt(it.last, w)
      it.last = w
      return setEraserAt(p)
    }
    if (it.kind === 'place') {
      return setPlaceRect({ x: Math.min(it.start.x, p.x), y: Math.min(it.start.y, p.y), w: Math.abs(p.x - it.start.x), h: Math.abs(p.y - it.start.y) })
    }
    if (it.kind === 'stroke-scale') {
      return setStrokeXform(scaleAbout(it.anchor, cornerScale(it.anchor, it.from, toWorld(vp, p))))
    }
    if (it.kind === 'stroke-rotate') {
      const w = toWorld(vp, p)
      let angle = Math.atan2(w.y - it.center.y, w.x - it.center.x) - it.start
      // With Shift in steps of 15°.
      if (e.shiftKey) angle = Math.round(angle / (Math.PI / 12)) * (Math.PI / 12)
      return setStrokeXform(rotateAbout(it.center, angle))
    }
    if (it.kind === 'stroke-drag') {
      const d = { x: p.x - it.start.x, y: p.y - it.start.y }
      if (!it.active && Math.hypot(d.x, d.y) < DRAG_THRESHOLD) return
      it.active = true
      return setStrokeOffset({ dx: d.x / vp.zoom, dy: d.y / vp.zoom })
    }
    if (it.kind === 'lasso') {
      const prev = it.points[it.points.length - 1]
      if (Math.hypot(p.x - prev.x, p.y - prev.y) < 3) return
      it.points.push(p)
      setLasso(it.points.slice())
      // The catch is worked out once per frame, not per pointer event.
      if (!it.frame) {
        it.frame = requestAnimationFrame(() => {
          it.frame = 0
          if (interaction.current === it) props.onSelectStrokes?.(lassoHits(it))
        })
      }
      return
    }

    if (it.kind === 'pan') {
      if (it.menu && !it.menu.moved) {
        // A few pixels of slack, so a click with a shaky hand is still a click.
        if (Math.hypot(e.clientX - it.menu.x, e.clientY - it.menu.y) < 4) return
        it.menu.moved = true
        setPanning(true)
      }
      const { from, origin } = it
      moveView(() => panBy(from, p.x - origin.x, p.y - origin.y))
    } else if (it.kind === 'resize') {
      setResizeBox(resized(it.node, p))
    } else if (it.kind === 'connect' || it.kind === 'reconnect') {
      const exclude = it.kind === 'connect' ? it.source : null
      const node = nodeAt(toWorld(vp, p), new Set(exclude ? [exclude] : []))
      const n = node ? scene.nodes.get(node) : undefined
      // A side is fixed only when the line is dropped right on its anchor; anywhere
      // else on the element the route picks the sides that face each other.
      const target = n ? { node: n.id, anchor: nearestAnchor(screenRect(n), p, 9) } : null
      setDraft((d) => d && { ...d, to: target?.anchor && n ? anchorPoint(screenRect(n), target.anchor) : p, target })
    } else if (it.kind === 'drag') {
      const dx = p.x - it.start.x
      const dy = p.y - it.start.y
      if (!it.active && Math.hypot(dx, dy) < DRAG_THRESHOLD) return
      it.active = true
      let wx = dx / vp.zoom
      let wy = dy / vp.zoom
      // Align with other topics (Alt turns it off); the grid takes over when enabled.
      const lead = scene.nodes.get(it.ids[0])
      if (lead && !e.altKey && !scene.sheetStyle.snap_to_grid) {
        const r = nodeRect(lead)
        const others = scene.order.filter((n) => !it.moving.has(n.id) && !isHidden(n) && intersects(nodeRect(n), visibleWorld(vp, 200))).map(nodeRect)
        const snap = snapBox({ ...r, x: r.x + wx, y: r.y + wy }, others, 6 / vp.zoom)
        wx += snap.dx
        wy += snap.dy
        setGuides(snap.guides)
      } else {
        setGuides([])
      }
      setDragOffset({ ids: it.moving, dx: wx, dy: wy })
      // Dropping onto a topic re-parents in mind maps only; diagram elements stay flat.
      // In automatic layouts a near miss counts too; on free sheets topics are placed
      // next to each other on purpose, so only a direct hit re-parents there.
      if (sheet.kind !== 'mindmap') setDropTarget(null)
      else {
        const candidates = scene.order.filter((n) => !isHidden(n) && !it.moving.has(n.id)).map((n) => ({ id: n.id, ...nodeBounds(n) }))
        const r = lead ? nodeRect(lead) : null
        const hit = dropTargetAt(candidates, toWorld(vp, p), r && { ...r, x: r.x + wx, y: r.y + wy }, props.layout === 'free' ? 0 : 26 / vp.zoom)
        setDropTarget(hit)
        // Say before the drop what it will do.
        const sign = dropSign.current
        const words = hit ? (props.dropHint?.(hit, it.ids) ?? '') : ''
        if (sign) {
          sign.textContent = words
          sign.style.display = words ? 'block' : 'none'
          sign.style.transform = `translate(${p.x + 16}px, ${p.y + 20}px)`
        }
      }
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
      const hits = contentOff ? [] : scene.order.filter((n) => !isHidden(n) && intersects(nodeBounds(n), world)).map((n) => n.id)
      const nodes = [...new Set([...it.base.nodes, ...hits])]
      onSelection({ nodes, edges: it.base.edges, frames: [] })
    }
  }

  const finish = (e: ReactPointerEvent) => {
    const it = interaction.current
    if (!it || it.pointer !== e.pointerId) return
    interaction.current = null
    if (it.kind === 'pan' && it.menu) {
      rightAt.current = e.timeStamp
      setPanning(false)
      if (!it.menu.moved && e.type !== 'pointercancel') openMenu(it.menu.x, it.menu.y)
      return
    }
    if (it.kind === 'place') {
      const r = placeRect
      setPlaceRect(null)
      if (!r || !props.place || props.place === 'connect' || e.type === 'pointercancel') return
      const click = r.w < 6 && r.h < 6
      const a = toWorld(vp, { x: r.x, y: r.y })
      props.onPlace?.(props.place, click ? { x: a.x, y: a.y, w: 0, h: 0 } : { x: a.x, y: a.y, w: r.w / vp.zoom, h: r.h / vp.zoom }, click)
      return
    }
    if (it.kind === 'draw') {
      cancelAnimationFrame(it.frame)
      clearTimeout(it.hold)
      previewRef.current?.setAttribute('d', '')
      // Detail finer than a quarter of a screen pixel is not kept.
      if (it.world.length && e.type !== 'pointercancel') {
        const path = { ...finishStroke(it.world, 0.25 / vp.zoom), nib: it.nib }
        if (it.target && scene.nodes.has(it.target)) props.onInk?.(it.target, path)
        else props.onStroke?.(path)
      }
      return
    }
    if (it.kind === 'erase') {
      if (erasing.size) props.onErase?.([...erasing].map((id) => ({ id, pieces: [] })))
      if (cutsRef.current.size) props.onErase?.([...cutsRef.current].map(([id, parts]) => ({ id, pieces: parts.map((s) => ({ points: s.points, cut: [s.cut_ends[0], s.cut_ends[1]] as [boolean, boolean] })) })))
      // A pointer that is not a mouse leaves: no circle without it.
      if (e.pointerType !== 'mouse') setEraserAt(null)
      return
    }
    if (it.kind === 'stroke-scale' || it.kind === 'stroke-rotate') {
      const m = strokeXform
      const ids = new Set(props.selectedStrokes ?? [])
      const shapes = m ? sheet.strokes.filter((s) => ids.has(s.id)).map((s) => reshape(s, m)) : []
      // The preview stays until the core has the new shapes, so nothing jumps back in between.
      if (shapes.length && props.onReshapeStrokes) props.onReshapeStrokes(shapes)
      else setStrokeXform(null)
      return
    }
    if (it.kind === 'stroke-drag') {
      const off = strokeOffset
      if (!it.active || !off) return setStrokeOffset(null)
      const r2 = (n: number) => Math.round(n * 100) / 100
      const moves = sheet.strokes.filter((s) => it.ids.includes(s.id)).map((s) => ({ stroke: s.id, origin: { x: r2(s.origin.x + off.dx), y: r2(s.origin.y + off.dy) } }))
      // The offset stays until the core has moved the strokes, so that they do not jump back in between.
      if (moves.length) props.onMoveStrokes?.(moves)
      else setStrokeOffset(null)
      return
    }
    if (it.kind === 'lasso') {
      cancelAnimationFrame(it.frame)
      setLasso(null)
      if (it.points.length >= 3) props.onSelectStrokes?.(lassoHits(it))
      return
    }
    if ((it.kind === 'connect' || it.kind === 'reconnect') && draft) {
      const target = draft.target
      const anchor = (target?.anchor ?? null) as Anchor | null
      if (it.kind === 'connect') {
        if (target) props.onConnect(it.source, it.anchor, target.node, anchor, toWorld(vp, local(e)))
        else if (Math.hypot(draft.to.x - draft.from.x, draft.to.y - draft.from.y) > 24) props.onConnect(it.source, it.anchor, null, null, toWorld(vp, local(e)))
      } else if (target) {
        props.onReconnect(it.edge, it.end, target.node, anchor)
      } else if (Math.hypot(draft.to.x - draft.from.x, draft.to.y - draft.from.y) > 24) {
        // An end pulled into empty space: the line cannot end in nothing, so its element comes along.
        props.onStretch?.(it.edge, it.end, toWorld(vp, local(e)))
      }
      setDraft(null)
      return
    }
    setGuides([])
    if (it.kind === 'resize' && resizeBox) {
      props.onResize?.(it.node, { x: resizeBox.w, y: resizeBox.h }, { x: resizeBox.x + resizeBox.w / 2, y: resizeBox.y + resizeBox.h / 2 })
    }
    setResizeBox(null)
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
      props.onMove(moves, it.ids, dropTarget)
    }
    if (dropSign.current) dropSign.current.style.display = 'none'
    setDragOffset(null)
    setDropTarget(null)
    setMarquee(null)
    setPanning(false)
  }

  const onDoubleClick = (e: React.MouseEvent) => {
    if (props.draw || contentOff || props.readOnly) return
    // The first click captures the pointer (for a possible drag), so the
    // browser reports the canvas as target. Look at what is under the pointer.
    const under = document.elementsFromPoint(e.clientX, e.clientY)
    if (under.some((el) => el.closest('.overlay'))) return
    const attr = (name: string) => under.map((el) => el.closest(`[${name}]`)?.getAttribute(name)).find(Boolean)
    // A double-click on a table opens its cells in the sidebar; elsewhere on the topic it edits the title.
    const tableId = attr('data-table')
    if (tableId) {
      const cell = under.map((el) => el.closest('[data-cell]')).find(Boolean)
      const [r, c] = (cell?.getAttribute('data-cell') ?? '').split('|').map(Number)
      // On a cell: edit it in place. On the border: open the whole table in the sidebar.
      if (cell && props.onEditCell && Number.isFinite(r) && Number.isFinite(c)) return props.onEditCell(tableId, r, c)
      return props.onOpenDetails(tableId, 'table')
    }
    // A double-click on a picture shows it large in the details; on the title it edits the title.
    const picture = attr('data-picture')
    if (picture) return props.onOpenDetails(picture, 'attachments')
    const nodeId = attr('data-node')
    if (nodeId) return props.onEditNode(nodeId)
    const edgeId = attr('data-edge')
    if (edgeId) return props.onEditEdge(edgeId)
    const frameId = attr('data-frame')
    if (frameId) return props.onEditFrame(frameId)
    props.onCreateAt(toWorld(vp, local(e)))
  }

  // Culling: only what intersects the visible world area (plus a margin).
  const view = visibleWorld(vp, CULL_MARGIN_PX)
  const visible = scene.order.filter((n) => !isHidden(n) && intersects(worldBounds(n), view))
  useLayoutEffect(() => {
    // Strokes with a texture (grain, blur) are costly to draw anew, plain ones cheap.
    const area = visibleWorld(vp)
    let cost = 0
    for (const st of strokes) {
      if (cost > HEAVY_STROKES) break
      if (intersects(strokeBounds(st), area)) cost += LOOKS[st.tool].texture === 'none' ? 1 : 25
    }
    heavy.current = visible.length > HEAVY_VIEW || cost > HEAVY_STROKES
  })
  const dimmed = (id: string) => filter?.mode === 'dim' && !filter.matches.has(id)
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

  // Branch lines take the child's line style; the arrangement decides where they attach.
  const connectors: ReactNode[] = []
  const layout = props.layout
  const central = sheet.roots[0] ? scene.nodes.get(sheet.roots[0]) : undefined
  const centralRect = central && screenRect(central)
  const bones = new Map<string, { from: Vec; to: Vec }>()
  const strokeOf = (n: SceneNode) => Math.max(0.5, n.style.line_width * z)
  const lineProps = (n: SceneNode) => ({
    opacity: dimmed(n.id) ? 0.22 : undefined,
    fill: 'none',
    stroke: css(n.style.line_color),
    strokeWidth: strokeOf(n),
    strokeDasharray: dashArray(n.style.line_dash, strokeOf(n)),
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  })

  // Spine of the fishbone and axis of the timeline.
  if (central && centralRect && !central.hidden && central.node.children.length && (layout === 'fishbone' || layout === 'timeline')) {
    const mains = central.node.children.map((id) => scene.nodes.get(id)).filter((m): m is SceneNode => !!m && !isHidden(m))
    const cy = centralRect.y + centralRect.h / 2
    const w = Math.max(1, (central.style.line_width || 2) * z * 1.6)
    // The spine takes the central topic's colour: its fill if it has one, else its border.
    const cf = central.style.fill
    const visibleFill = cf.type === 'solid' && !cf.color.endsWith('00') && cf.color.toLowerCase() !== sheetColor.toLowerCase()
    const color = css(visibleFill ? cf.color : central.style.border_width > 0 ? central.style.border_color : central.style.text_color)
    if (layout === 'fishbone') {
      for (const m of mains) bones.set(m.id, fishBone(screenRect(m), cy, m.style.margin * z))
      const far = Math.min(centralRect.x, ...[...bones.values()].map((b) => b.to.x)) - 24 * z
      connectors.push(<path key="spine" d={`M${centralRect.x},${cy} H${far}`} stroke={color} strokeWidth={w} strokeLinecap="round" fill="none" />)
    } else {
      const far = Math.max(...mains.map((m) => screenRect(m).x + screenRect(m).w)) + 40 * z
      connectors.push(
        <path key="axis" d={`M${centralRect.x + centralRect.w},${cy} H${far} M${far - 10 * z},${cy - 6 * z} L${far},${cy} L${far - 10 * z},${cy + 6 * z}`} stroke={color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" fill="none" />,
      )
    }
  }

  for (const n of scene.order) {
    if (isHidden(n) || !n.node.parent) continue
    const parent = scene.nodes.get(n.node.parent)
    if (!parent || !intersects(spanOf(worldRect(parent), worldRect(n)), view)) continue
    const s = n.style
    const pr = screenRect(parent)
    const cr = screenRect(n)
    const underlined = s.shape === 'underline'
    const fromCentral = parent.isCentral && parent.id === central?.id

    if (layout === 'fishbone' && fromCentral && centralRect) {
      const bone = bones.get(n.id) ?? fishBone(cr, centralRect.y + centralRect.h / 2, n.style.margin * z)
      connectors.push(<path key={n.id} d={`M${bone.from.x},${bone.from.y} L${bone.to.x},${bone.to.y}`} {...lineProps(n)} />)
      continue
    }
    if (layout === 'fishbone' && parent.node.parent === central?.id && bones.has(parent.id)) {
      const y = cr.y + (underlined ? cr.h : cr.h / 2)
      const x = boneX(bones.get(parent.id)!, y)
      connectors.push(<path key={n.id} d={`M${cr.x + cr.w},${y} H${x}`} {...lineProps(n)} />)
      continue
    }
    if (layout === 'timeline' && fromCentral && centralRect) {
      const cy = centralRect.y + centralRect.h / 2
      const above = cr.y + cr.h / 2 < cy
      const x = cr.x + cr.w / 2
      connectors.push(<path key={n.id} d={`M${x},${above ? cr.y + cr.h : cr.y} V${cy}`} {...lineProps(n)} />)
      continue
    }
    if (layout === 'timeline' && parent.node.parent === central?.id) {
      const above = cr.y < pr.y
      const x = pr.x + 12 * z
      const y = cr.y + (underlined ? cr.h : cr.h / 2)
      connectors.push(<path key={n.id} d={`M${x},${above ? pr.y : pr.y + pr.h} V${y} H${cr.x}`} {...lineProps(n)} />)
      continue
    }
    if (layout === 'radial' && !parent.node.parent) {
      connectors.push(<path key={n.id} d={radialLine(pr, cr)} {...lineProps(n)} />)
      continue
    }
    const vertical = layout === 'tree_down' || layout === 'org_chart'
    if (vertical && parent.node.parent && !n.node.pinned) {
      // Indented list below a main branch: down the left side, then across.
      const spine = pr.x + (STACK_INDENT / 2) * z
      const y = underlined ? cr.y + cr.h : cr.y + cr.h / 2
      const d = layout === 'org_chart' || s.line_shape === 'orthogonal' || s.line_shape === 'straight'
        ? `M${spine},${pr.y + pr.h} V${y} H${cr.x}`
        : `M${spine},${pr.y + pr.h} V${y - 8 * z} Q${spine},${y} ${spine + 8 * z},${y} H${cr.x}`
      connectors.push(<path key={n.id} d={d} {...lineProps(n)} />)
      continue
    }

    const force = vertical && !parent.node.parent ? 'v' : layout === 'free' || n.node.pinned ? undefined : 'h'
    const attach = attachPoints(pr, cr, underlined && force !== 'v', force)
    const shape = layout === 'org_chart' ? 'orthogonal' : s.line_shape
    const width = strokeOf(n)
    if (s.line_taper && shape !== 'orthogonal' && s.line_dash === 'solid') {
      connectors.push(<path key={n.id} d={taperedPath(attach, shape, width * 2.2, width * 0.8)} fill={css(s.line_color)} opacity={dimmed(n.id) ? 0.22 : undefined} />)
    } else {
      connectors.push(<path key={n.id} d={linePath(attach, shape)} {...lineProps(n)} />)
    }
  }

  const edgeDefs: ReactNode[] = []
  // Segments of routed lines already drawn; later lines jump over them.
  const drawnSegments: [Vec, Vec][] = []
  const edges = Object.values(sheet.edges).flatMap((edge) => {
    const a = scene.nodes.get(edge.source)
    const b = scene.nodes.get(edge.target)
    const style = props.edgeStyles[edge.id] as Full | undefined
    if (!a || !b || isHidden(a) || isHidden(b) || !style) return []
    if (!intersects(spanOf(worldRect(a), worldRect(b)), view)) return []
    const sel = selectedEdges.has(edge.id)
    const color = sel ? 'var(--selection)' : css(style.line_color)
    const key = edge.id.replace(/[^a-zA-Z0-9]/g, '')
    const size = Math.max(4, style.arrow_size * z)
    const start = arrowMarker(`as${key}`, style.arrow_start, color, size, css(sheetColor), edgeDefs)
    const end = arrowMarker(`ae${key}`, style.arrow_end, color, size, css(sheetColor), edgeDefs)
    const route = props.routes[edge.id]
    const moving = dragOffset && (dragOffset.ids.has(edge.source) || dragOffset.ids.has(edge.target))
    if (style.line_shape === 'orthogonal' && route && route.length >= 2 && !moving) {
      const pts = route.map((p) => toScreen(vp, p))
      const jump = style.line_jumps ? Math.max(3, 5 * z) : null
      const d = routePath(pts, drawnSegments, jump)
      drawnSegments.push(...segments(pts))
      const [p, q] = segments(pts)[Math.floor((pts.length - 1) / 2)]
      return [{ edge, style, sel, color, start, end, d, mid: center({ x: Math.min(p.x, q.x), y: Math.min(p.y, q.y), w: Math.abs(p.x - q.x), h: Math.abs(p.y - q.y) }), ends: [pts[0], pts[pts.length - 1]] as [Vec, Vec] }]
    }
    const geo = anchoredEdge(screenRect(a), screenRect(b), style.line_shape, edge.source_anchor, edge.target_anchor)
    return [{ edge, style, sel, color, start, end, d: geo.d, mid: geo.mid, ends: [geo.s, geo.e] as [Vec, Vec] }]
  })

  // Frames: around their members' subtrees, with a title bar on top.
  const frames = Object.values(sheet.frames).flatMap((f) => {
    const style = props.frameStyles[f.id] as Full | undefined
    const inside = [...withDescendants(sheet, f.members)]
      .map((id) => scene.nodes.get(id))
      .filter((n): n is SceneNode => !!n && !isHidden(n))
    if (!style || !inside.length) return []
    const b = unionRects(inside.map(worldBounds))!
    const titleH = style.font_size * 2
    const r: Rect = {
      x: b.x - style.padding_x,
      y: b.y - style.padding_y - titleH,
      w: b.w + 2 * style.padding_x,
      h: b.h + 2 * style.padding_y + titleH,
    }
    if (!intersects(r, view)) return []
    const tl = toScreen(vp, r)
    return [{ f, style, screen: { x: tl.x, y: tl.y, w: r.w * z, h: r.h * z }, titleH: titleH * z }]
  })
  const frameDefs: ReactNode[] = []
  const selectedFrames = new Set(selection.frames)

  // Sheet background and grid from the theme.
  const bgDefs: ReactNode[] = []
  const background = paint(sheetStyle.fill, 'sheetbg', bgDefs)
  const step = gridStep(z, sheetStyle.grid_spacing)
  const phase = gridPhase(vp, step)
  const px = step * z
  const dotR = Math.min(1.4, Math.max(0.8, px / 24))
  const gridColor = css(sheetStyle.grid_color)

  const cursor = panning ? 'grabbing' : props.panMode ? 'grab' : props.draw === 'eraser' ? 'none' : props.draw === 'select' ? 'default' : props.draw ? 'crosshair' : props.place === 'text' ? 'text' : props.place ? 'crosshair' : 'default'
  const pen = props.draw && typeof props.draw === 'object' ? props.draw : null
  const strokes = useMemo(() => {
    const known = new Set(sheet.strokes.map((s) => s.id))
    const waiting = (props.pendingStrokes ?? []).filter((s) => !known.has(s.id))
    // Strokes being erased are shown as what is left of them.
    const shown = cuts.size ? sheet.strokes.flatMap((s) => cuts.get(s.id) ?? [s]) : sheet.strokes
    return waiting.length ? [...shown, ...waiting] : shown
  }, [sheet.strokes, props.pendingStrokes, cuts])
  // Erased strokes fade, and dragged ones keep their offset, until the core has changed them.
  useEffect(() => {
    if (interaction.current) return
    setErasing((old) => (old.size ? new Set() : old))
    setStrokeOffset(null)
    setStrokeXform(null)
    cutsRef.current = new Map()
    setCuts((old) => (old.size ? new Map() : old))
  }, [sheet.strokes, sheet.nodes])
  const layers = useMemo(() => layersOf(sheet), [sheet])
  const byLayer = useMemo(() => strokesByLayer({ layers: sheet.layers, strokes }), [sheet.layers, strokes])
  const editable = useMemo(() => editableStrokes(sheet), [sheet])
  /** Handwriting on topics as strokes in sheet coordinates, for the eraser; ids `ink:<topic>:<stroke>`. */
  const erasable = (() => {
    const content = layersOf(sheet).find((l) => l.content)
    if (content && (!content.visible || content.locked)) return editable
    const proxies: Stroke[] = []
    for (const n of scene.order) {
      if (n.hidden || !n.node.ink.length) continue
      for (const s of n.node.ink) proxies.push({ ...s, id: `ink:${n.id}:${s.id}`, origin: { x: n.node.position.x + s.origin.x, y: n.node.position.y + s.origin.y } })
    }
    return proxies.length ? [...editable, ...proxies] : editable
  })()
  /** The handwriting of a topic as drawn: confirmed, waiting for the core, and what the eraser is doing to it. */
  const inkFor = (n: SceneNode): { strokes: Stroke[]; faded: ReadonlySet<string> } | undefined => {
    const own = n.node.ink
    const pending = props.pendingInk?.length ? props.pendingInk.filter((p) => p.node === n.id && !own.some((s) => s.id === p.stroke.id)).map((p) => p.stroke) : []
    if (!own.length && !pending.length) return undefined
    const proxy = (s: Stroke) => `ink:${n.id}:${s.id}`
    const strokes = cuts.size ? own.flatMap((s) => cuts.get(proxy(s))?.map((part) => ({ ...part, origin: s.origin })) ?? [s]) : own
    const faded = erasing.size ? new Set(own.filter((s) => erasing.has(proxy(s))).map((s) => s.id)) : NO_IDS
    return { strokes: pending.length ? [...strokes, ...pending] : strokes, faded }
  }
  const contentLayer = layers.find((l) => l.content) ?? layers[0]
  /** Topics cannot be picked while their layer is hidden or locked. */
  const contentOff = !contentLayer.visible || contentLayer.locked
  const selectedStrokes = useMemo(() => new Set(props.selectedStrokes ?? []), [props.selectedStrokes])
  const strokeLayers = (side: 'below' | 'above') => {
    const at = layers.indexOf(contentLayer)
    return (side === 'below' ? layers.slice(0, at) : layers.slice(at + 1))
      .filter((l) => l.visible)
      .map((l) => <StrokeLayer key={l.id} strokes={byLayer.get(l.id) ?? []} viewport={vp} fading={erasing} opacity={l.opacity} selected={selectedStrokes} offset={strokeOffset} matrix={strokeXform} />)
  }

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
      onPointerLeave={() => {
        setHovered(null)
        props.onPointerAt?.(null)
        if (!interaction.current) setEraserAt(null)
      }}
      onDoubleClick={onDoubleClick}
      // Pictures and text inside the canvas must never start the system's own
      // drag and drop: in WebKit it cancels moving and resizing.
      onDragStart={(e) => e.preventDefault()}
      onContextMenu={(e) => {
        e.preventDefault()
        // The right button's own press and release are handled as a drag or a click.
        // macOS sends this event on the press, Windows after the release.
        if (e.button === 2 && e.timeStamp - rightAt.current < 700) return
        openMenu(e.clientX, e.clientY)
      }}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'copy'
        const under = document.elementsFromPoint(e.clientX, e.clientY)
        const node = under.map((el) => el.closest('[data-node]')?.getAttribute('data-node')).find(Boolean) ?? null
        if (node !== dropTarget) setDropTarget(node)
      }}
      onDragLeave={() => setDropTarget(null)}
      onDrop={(e) => {
        const files = [...e.dataTransfer.files]
        if (!files.length || props.readOnly) return
        e.preventDefault()
        const under = document.elementsFromPoint(e.clientX, e.clientY)
        const node = under.map((el) => el.closest('[data-node]')?.getAttribute('data-node')).find(Boolean) ?? null
        setDropTarget(null)
        props.onDropFiles(files, node, toWorld(vp, local(e)))
      }}
      data-testid="canvas"
    >
      <div className="drop-sign" ref={dropSign} aria-hidden />
      <svg ref={svgRef} width={vp.width} height={vp.height} className={`canvas-svg ${props.animate && !dragOffset ? 'animating' : ''}`}>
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
          {frameDefs}
          <StrokeDefs />
        </defs>
        {!props.forExport?.transparent && <rect width={vp.width} height={vp.height} fill={background === 'none' ? '#ffffff' : background} />}
        {sheetStyle.grid !== 'none' && !props.forExport && <rect width={vp.width} height={vp.height} fill="url(#grid)" />}

        {strokeLayers('below')}
        <g className={`content-layer ${contentLayer.locked ? 'locked' : ''}`} opacity={contentLayer.opacity < 1 ? contentLayer.opacity : undefined} >
        {contentLayer.visible && (
        <>
        <g className="frames">
          {frames.map(({ f, style, screen, titleH }) => {
            const key = f.id.replace(/[^a-zA-Z0-9]/g, '')
            const fill = paint(style.fill, `fr${key}`, frameDefs)
            const bw = style.border_width * z
            const fs = style.font_size * z
            const sel = selectedFrames.has(f.id)
            return (
              <g key={f.id}>
                <rect
                  x={screen.x}
                  y={screen.y}
                  width={screen.w}
                  height={screen.h}
                  rx={style.border_radius * z}
                  fill={fill}
                  fillOpacity={style.fill_opacity}
                  stroke={sel ? 'var(--selection)' : bw > 0 ? css(style.border_color) : 'none'}
                  strokeWidth={sel ? Math.max(2, bw) : bw}
                  strokeDasharray={sel ? undefined : dashArray(style.border_dash, bw)}
                />
                <g data-frame={f.id} className="frame-title">
                  <rect x={screen.x} y={screen.y} width={screen.w} height={titleH} fill="transparent" />
                  {fs >= 4 && props.editingFrame !== f.id && (
                    <text
                      x={screen.x + style.padding_x * z}
                      y={screen.y + titleH * 0.62}
                      fontSize={fs}
                      fontWeight={style.font_weight}
                      fontStyle={style.italic ? 'italic' : undefined}
                      fill={css(style.text_color)}
                      fontFamily={fontStack(style.font_family)}
                    >
                      {f.title || '\u00a0'}
                    </text>
                  )}
                </g>
              </g>
            )
          })}
        </g>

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
                dimmed={dimmed(n.id)}
                pinned={props.layout !== 'free' && n.node.pinned}
                problem={props.problems?.get(n.id)}
                mastery={props.mastery?.[n.id]}
                sheetColor={sheetColor}
                glide={!props.forExport}
                ink={inkFor(n)}
              />
            )
          })}
        </g>

        </>
        )}
        </g>
        {props.marks &&
          visible
            .filter((n) => props.marks!.has(n.id))
            .map((n) => {
              const r = screenRect(n)
              return <rect key={`mark-${n.id}`} className={`time-mark ${props.marks!.get(n.id)}`} x={r.x - 5} y={r.y - 5} width={r.w + 10} height={r.h + 10} rx={8} pointerEvents="none" />
            })}
        {props.ghosts?.map((g) => {
          const tl = toScreen(vp, g.rect)
          const w = g.rect.w * vp.zoom
          const h = g.rect.h * vp.zoom
          return (
            <g key={`ghost-${g.id}`} className="time-ghost" pointerEvents="none">
              <rect x={tl.x} y={tl.y} width={w} height={h} rx={6} />
              <text x={tl.x + w / 2} y={tl.y + h / 2} textAnchor="middle" dominantBaseline="central" fontSize={Math.max(9, Math.min(15, 13 * vp.zoom))}>
                {g.text}
              </text>
            </g>
          )
        })}
        {strokeLayers('above')}
        {placeRect && placeRect.w + placeRect.h > 6 && (
          <rect className={`place-rect ${props.place ?? ''}`} x={placeRect.x} y={placeRect.y} width={placeRect.w} height={placeRect.h} rx={props.place === 'frame' ? 6 : 3} pointerEvents="none" />
        )}
        {props.draw === 'select' &&
          (() => {
            const box = selectedBox()
            if (!box) return null
            const m = strokeXform ?? IDENTITY
            const pts = boxCorners(box).map((c) => toScreen(vp, apply(m, c)))
            // The knob sits above the middle of the top edge, in the turned direction.
            const top = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 }
            const side = { x: pts[0].x - pts[3].x, y: pts[0].y - pts[3].y }
            const len = Math.hypot(side.x, side.y) || 1
            const knob = { x: top.x + (side.x / len) * 26, y: top.y + (side.y / len) * 26 }
            return (
              <g className="stroke-handles">
                <polygon points={pts.map((q) => `${q.x},${q.y}`).join(' ')} fill="none" stroke="var(--selection)" strokeWidth={1.2} strokeDasharray="5 3" pointerEvents="none" />
                <line x1={top.x} y1={top.y} x2={knob.x} y2={knob.y} stroke="var(--selection)" strokeWidth={1.2} pointerEvents="none" />
                <circle data-stroke-rotate="1" cx={knob.x} cy={knob.y} r={7} fill="var(--panel)" stroke="var(--selection)" strokeWidth={1.5} style={{ cursor: 'grab' }}>
                  <title>{t('draw.rotateHint')}</title>
                </circle>
                {pts.map((q, i) => (
                  <rect key={i} data-stroke-scale={i} x={q.x - 6} y={q.y - 6} width={12} height={12} rx={2} fill="var(--panel)" stroke="var(--selection)" strokeWidth={1.5} style={{ cursor: i % 2 ? 'nesw-resize' : 'nwse-resize' }}>
                    <title>{t('draw.scaleHint')}</title>
                  </rect>
                ))}
              </g>
            )
          })()}
        {props.zoomBox &&
          (() => {
            const tl = toScreen(vp, props.zoomBox)
            return <rect className="zoom-box" x={tl.x} y={tl.y} width={props.zoomBox.w * vp.zoom} height={props.zoomBox.h * vp.zoom} rx={3} strokeWidth={1.5} />
          })()}
        {pen &&
          (() => {
            const view = visibleWorld(vp, 200)
            const base = strokeBase(vp)
            return (
              <g className="stroke-preview" transform={strokeTransform(vp)} pointerEvents="none">
                {LOOKS[pen.tool].texture === 'soft' && (
                  <filter id="stk-preview" filterUnits="userSpaceOnUse" x={view.x - base.x} y={view.y - base.y} width={view.w} height={view.h} colorInterpolationFilters="sRGB">
                    <feGaussianBlur stdDeviation={softBlur(pen.width)} />
                  </filter>
                )}
                <path ref={previewRef} fill={pen.color} filter={textureFilter(pen.tool, 'stk-preview')} style={LOOKS[pen.tool].multiply ? { mixBlendMode: 'multiply' } : undefined} />
              </g>
            )
          })()}

        {edges
          .filter(({ sel }) => sel)
          .map(({ edge, ends }) => (
            <g key={`ends-${edge.id}`}>
              {(['source', 'target'] as const).map((end, i) => (
                <circle
                  key={end}
                  data-edge-end={`${edge.id}|${end}`}
                  className="edge-end"
                  cx={ends[i].x}
                  cy={ends[i].y}
                  r={6}
                  fill="var(--panel)"
                  stroke="var(--selection)"
                  strokeWidth={2}
                />
              ))}
            </g>
          ))}

        {guides.map((g, i) => {
          const a = toScreen(vp, g.axis === 'x' ? { x: g.at, y: g.from } : { x: g.from, y: g.at })
          const b = toScreen(vp, g.axis === 'x' ? { x: g.at, y: g.to } : { x: g.to, y: g.at })
          return <line key={i} className="guide" x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#e8338a" strokeWidth={1} strokeDasharray="4 3" />
        })}

        {(() => {
          // Anchors of the hovered topic, or of the topic a line is being drawn to.
          const id = draft?.target?.node ?? (dragOffset ? null : hovered)
          const n = id ? scene.nodes.get(id) : undefined
          if (!n || isHidden(n) || vp.zoom < 0.3) return null
          const r = screenRect(n)
          return (
            <g data-anchor-host={n.id} className="anchors">
              {/* The centre is only a target while drawing; as a handle it would block dragging the topic. */}
              {ANCHORS.filter((a) => a !== 'center' || draft).map((a) => {
                const q = anchorPoint(r, a)
                const active = draft?.target?.node === n.id && draft.target.anchor === a
                return (
                  <circle
                    key={a}
                    data-anchor={`${n.id}|${a}`}
                    className="anchor"
                    cx={q.x}
                    cy={q.y}
                    r={active ? 6.5 : 4.5}
                    fill={active ? 'var(--selection)' : 'var(--panel)'}
                    stroke="var(--selection)"
                    strokeWidth={1.6}
                  />
                )
              })}
            </g>
          )
        })()}

        {draft && (
          <path
            d={`M${draft.from.x},${draft.from.y} L${draft.to.x},${draft.to.y}`}
            stroke="var(--selection)"
            strokeWidth={2}
            strokeDasharray="6 4"
            fill="none"
            pointerEvents="none"
          />
        )}

        {resizeBox &&
          (() => {
            const tl = toScreen(vp, resizeBox)
            return <rect x={tl.x} y={tl.y} width={resizeBox.w * z} height={resizeBox.h * z} fill="none" stroke="var(--selection)" strokeDasharray="4 3" pointerEvents="none" />
          })()}
        {props.draw === 'eraser' && eraserAt && <circle className="eraser-ring" cx={eraserAt.x} cy={eraserAt.y} r={(props.eraser?.size ?? 16) / 2} pointerEvents="none" />}
        {lasso && lasso.length > 1 && <path className="lasso" d={`M${lasso.map((q) => `${q.x},${q.y}`).join('L')}Z`} pointerEvents="none" />}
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
      {frames
        .filter(({ f }) => f.id === props.editingFrame)
        .map(({ f, style, screen, titleH }) => (
          <input
            key={f.id}
            className="frame-editor overlay"
            autoFocus
            defaultValue={f.title}
            style={{ left: screen.x + style.padding_x * z - 4, top: screen.y + titleH * 0.15, height: titleH * 0.7, fontSize: style.font_size * z, width: Math.max(160, screen.w * 0.6) }}
            onPointerDown={(e) => e.stopPropagation()}
            onBlur={(e) => {
              props.onFrameTitle(f.id, e.target.value)
              props.onEditFrame(null)
            }}
            onKeyDown={(e) => {
              e.stopPropagation()
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
              if (e.key === 'Escape') props.onEditFrame(null)
            }}
          />
        ))}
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

/** The corners of a box clockwise from the top left. */
function boxCorners(b: Rect): Vec[] {
  return [
    { x: b.x, y: b.y },
    { x: b.x + b.w, y: b.y },
    { x: b.x + b.w, y: b.y + b.h },
    { x: b.x, y: b.y + b.h },
  ]
}
