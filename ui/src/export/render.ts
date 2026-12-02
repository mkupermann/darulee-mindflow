import { createElement } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { assetUrl } from '../api'
import { Canvas } from '../canvas/Canvas'
import { contentBounds, type Scene } from '../canvas/scene'
import { EMPTY_SELECTION } from '../canvas/selection'
import type { Rect } from '../canvas/viewport'
import type { LayoutKind } from '../generated/LayoutKind'
import type { Point } from '../generated/Point'
import type { Sheet } from '../generated/Sheet'
import type { Style } from '../generated/Style'

export interface SheetDrawing {
  /** A complete SVG document, `width` × `height` drawing units (CSS px at 100 %). */
  svg: string
  width: number
  height: number
}

export interface DrawInput {
  sheet: Sheet
  scene: Scene
  edgeStyles: Record<string, Style>
  frameStyles: Record<string, Style>
  layout: LayoutKind
  routes: Record<string, Point[]>
  /** No sheet background (PNG with transparency). */
  transparent: boolean
  /** Only these topics (a branch); all when null. */
  only?: Set<string> | null
}

/** Space around the content in the drawing. */
export const DRAWING_MARGIN = 24

const noop = () => {}

/**
 * Draws a sheet with the very code that draws the screen (one drawing path),
 * at 100 %, without grid, selection or handles. Images point at `asset:<name>`
 * so the core can embed them.
 */
export function drawSheet(input: DrawInput): SheetDrawing | null {
  const scene = input.only ? filterScene(input.scene, input.only) : input.scene
  const b = contentBounds(scene)
  if (!b) return null
  const box: Rect = { x: b.x - DRAWING_MARGIN, y: b.y - DRAWING_MARGIN, w: b.w + 2 * DRAWING_MARGIN, h: b.h + 2 * DRAWING_MARGIN }
  const width = Math.ceil(box.w)
  const height = Math.ceil(box.h)
  const host = document.createElement('div')
  host.style.cssText = `position:fixed;left:-${width + 1000}px;top:0;width:${width}px;height:${height}px;visibility:hidden;pointer-events:none`
  document.body.appendChild(host)
  const root = createRoot(host)
  try {
    flushSync(() =>
      root.render(
        createElement(Canvas, {
          sheet: input.sheet,
          scene,
          edgeStyles: input.edgeStyles,
          frameStyles: input.frameStyles,
          layout: input.layout,
          routes: input.routes,
          filter: null,
          editingFrame: null,
          onEditFrame: noop,
          onFrameTitle: noop,
          onOpenDetails: noop,
          onContextMenu: noop,
          onDropFiles: noop,
          onConnect: noop,
          onReconnect: noop,
          viewport: { cx: box.x + width / 2, cy: box.y + height / 2, zoom: 1, width, height },
          onViewport: noop,
          selection: EMPTY_SELECTION,
          onSelection: noop,
          panMode: false,
          editingId: null,
          onEditNode: noop,
          onEditEdge: noop,
          onMove: noop,
          onToggleCollapse: noop,
          onCreateAt: noop,
          forExport: { transparent: input.transparent },
        }),
      ),
    )
    const svg = host.querySelector('svg')
    if (!svg) return null
    return { svg: serialize(svg, width, height), width, height }
  } finally {
    root.unmount()
    host.remove()
  }
}

/** A scene with only some topics (and the frames/links between them). */
function filterScene(scene: Scene, only: Set<string>): Scene {
  const nodes = new Map([...scene.nodes].filter(([id]) => only.has(id)))
  return { ...scene, nodes, order: scene.order.filter((n) => only.has(n.id)) }
}

/** Standalone SVG text: namespaces, resolved CSS variables, `asset:` images. */
export function serialize(svg: SVGSVGElement, width: number, height: number): string {
  const clone = svg.cloneNode(true) as SVGSVGElement
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  clone.setAttribute('width', String(width))
  clone.setAttribute('height', String(height))
  clone.setAttribute('viewBox', `0 0 ${width} ${height}`)
  clone.removeAttribute('class')
  const prefix = assetUrl('')
  for (const img of clone.querySelectorAll('image')) {
    const href = img.getAttribute('href') ?? ''
    // Written under another name and renamed in the text below: a browser would try to load `asset:` at once.
    if (href.startsWith(prefix)) {
      img.removeAttribute('href')
      img.setAttribute('asset-href', `asset:${href.slice(prefix.length)}`)
    }
  }
  // Event-only attributes and test hooks are of no use in a file.
  for (const el of clone.querySelectorAll('*')) {
    for (const a of [...el.attributes]) {
      if (a.name.startsWith('data-') || a.name === 'class' || a.name === 'tabindex') el.removeAttribute(a.name)
    }
  }
  // The bundled fonts are variable; the PDF/PNG renderer picks the weight
  // from this setting, not from font-weight alone.
  for (const el of clone.querySelectorAll('[font-weight]')) {
    const w = Number(el.getAttribute('font-weight'))
    if (Number.isFinite(w)) el.setAttribute('font-variation-settings', `'wght' ${w}`)
  }
  const root = getComputedStyle(document.documentElement)
  const text = new XMLSerializer().serializeToString(clone)
  return text.replace(/ asset-href="/g, ' href="').replace(/var\((--[\w-]+)\)/g, (_, name: string) => root.getPropertyValue(name).trim() || '#000')
}
