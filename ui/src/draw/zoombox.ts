// Where the zoom writing window sits on a page and how it moves on.

import type { Node } from '../generated/Node'

/** The part of the page shown: top-left corner and width in sheet units. */
export interface ZoomBox {
  x: number
  y: number
  w: number
}

/** Height of the strip on screen. */
export const STRIP_HEIGHT = 190
/** Writing that ends beyond this share of the window moves it on. */
export const ADVANCE_AT = 0.72

/** The page's top-left corner and size in sheet units. */
export function pageRect(n: Node): { x: number; y: number; w: number; h: number } {
  const w = n.size?.x ?? 595
  const h = n.size?.y ?? 842
  return { x: n.position.x - w / 2, y: n.position.y - h / 2, w, h }
}

/** Where writing starts on a page: after the margin, the first line at 70 % of the window. */
export function firstBox(n: Node, stripWidth: number): ZoomBox {
  const r = pageRect(n)
  const s = n.page?.spacing ?? 32
  const w = Math.min(r.w * 0.42, 260)
  const h = (STRIP_HEIGHT * w) / stripWidth
  const left = r.x + (n.page?.lines === 'ruled' ? s * 2.5 + 6 : s)
  const line = r.y + (n.page?.lines === 'ruled' ? s * 3 : s * 2)
  return { x: left, y: line - h * 0.7, w }
}

/**
 * The window after writing that reached `right` (sheet x): half a window
 * further, or the next line from the margin when the page ends.
 */
export function advance(box: ZoomBox, right: number, n: Node, stripWidth: number): ZoomBox {
  if (right < box.x + box.w * ADVANCE_AT) return box
  return step(box, 1, n, stripWidth)
}

/** Half a window forward (1) or back (-1); past the page's edge onto the next or previous line. */
export function step(box: ZoomBox, dir: 1 | -1, n: Node, stripWidth: number): ZoomBox {
  const r = pageRect(n)
  const s = n.page?.spacing ?? 32
  const first = firstBox(n, stripWidth)
  const x = box.x + dir * box.w * 0.5
  if (dir > 0 && x + box.w > r.x + r.w) return newLine(box, n, stripWidth)
  if (dir < 0 && x < first.x - 1) {
    const back = { ...box, y: box.y - s, x: r.x + r.w - box.w }
    return back.y < first.y - 1 ? { ...box, x: first.x } : back
  }
  return { ...box, x }
}

/** The start of the next line. */
export function newLine(box: ZoomBox, n: Node, stripWidth: number): ZoomBox {
  const r = pageRect(n)
  const s = n.page?.spacing ?? 32
  const h = (STRIP_HEIGHT * box.w) / stripWidth
  const y = Math.min(box.y + s, r.y + r.h - h)
  return { ...box, x: firstBox(n, stripWidth).x, y }
}

