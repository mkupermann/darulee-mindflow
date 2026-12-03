// A handwritten note as a picture file: an SVG anyone can look at (Finder,
// browser, Obsidian), which also carries the strokes so the app can go on
// editing it. Width and units are those of the note pad.

import type { Stroke } from '../generated/Stroke'
import { strokeBounds, strokeOpacity, strokePath } from './strokes'

/** Width of the note pad in its own units (the same as the core's `Page::NOTE_WIDTH`). */
export const PAD_WIDTH = 600
/** Height a pad has at least, and the room kept free below the writing. */
export const PAD_MIN_HEIGHT = 360
export const PAD_ROOM = 180
/** Distance of the ruled lines on the pad. */
export const PAD_LINE = 32

const META_ID = 'darulee-ink'

/** How tall the pad is for these strokes: the writing plus room to go on. */
export function padHeight(strokes: Stroke[]): number {
  let bottom = 0
  for (const s of strokes) {
    const b = strokeBounds(s)
    bottom = Math.max(bottom, b.y + b.h)
  }
  return Math.max(PAD_MIN_HEIGHT, Math.ceil((bottom + PAD_ROOM) / PAD_LINE) * PAD_LINE)
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** The picture of a handwritten note, with the strokes inside for editing. */
export function inkSvg(strokes: Stroke[]): string {
  const h = padHeight(strokes)
  const paths = strokes
    .map((s) => `<path transform="translate(${s.origin.x},${s.origin.y})" d="${strokePath(s)}" fill="${s.color}" fill-opacity="${strokeOpacity(s)}"/>`)
    .join('')
  const data = esc(JSON.stringify({ version: 1, width: PAD_WIDTH, strokes }))
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${PAD_WIDTH}" height="${h}" viewBox="0 0 ${PAD_WIDTH} ${h}"><metadata id="${META_ID}">${data}</metadata><rect width="${PAD_WIDTH}" height="${h}" fill="#ffffff"/>${paths}</svg>`
}

/** The strokes inside a handwriting picture; an empty list for anything else. */
export function parseInkSvg(svg: string | null | undefined): Stroke[] {
  if (!svg) return []
  const m = new RegExp(`<metadata id="${META_ID}">([\\s\\S]*?)</metadata>`).exec(svg)
  if (!m) return []
  try {
    const text = m[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
    const data = JSON.parse(text) as { version?: number; strokes?: unknown }
    if (data.version !== 1 || !Array.isArray(data.strokes)) return []
    return data.strokes.filter(
      (s): s is Stroke =>
        !!s && typeof s === 'object' && typeof (s as Stroke).id === 'string' && Array.isArray((s as Stroke).points) && typeof (s as Stroke).color === 'string' && typeof (s as Stroke).width === 'number',
    )
  } catch {
    return []
  }
}

/** The line a note uses to show its handwriting: `![[Name.ink.svg]]`. */
export function inkEmbed(noteLeaf: string): string {
  return `![[${noteLeaf}.ink.svg]]`
}

/** The note a handwriting embed belongs to, relative to the note it is in; null for other text. */
export function inkNoteOf(text: string, inNote: string): string | null {
  const m = /^!\[\[([^\]|#]+)\.ink\.svg\]\]$/.exec(text.trim())
  if (!m) return null
  const dir = inNote.includes('/') ? inNote.slice(0, inNote.lastIndexOf('/') + 1) : ''
  return m[1].includes('/') ? m[1] : dir + m[1]
}
