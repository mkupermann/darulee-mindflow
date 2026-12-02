import { cssFont } from '../canvas/fonts'
import type { MeasureFn } from '../canvas/text'
import type { Document } from '../generated/Document'
import type { ExportContent } from '../generated/ExportContent'
import type { Node } from '../generated/Node'
import type { Sheet } from '../generated/Sheet'
import { t } from '../i18n'
import type { SheetDrawing } from './render'

export type Paper = 'a3' | 'a4' | 'a5' | 'letter' | 'legal' | 'fit'
export type Orientation = 'auto' | 'portrait' | 'landscape'
/** `fit`: the whole map on one page; `tile`: at 100 % over as many pages as needed. */
export type MapMode = 'fit' | 'tile'

export interface PageSetup {
  paper: Paper
  orientation: Orientation
  marginMm: number
  mapMode: MapMode
  /** Sheet name above the map and page numbers below. */
  header: boolean
}

/** Points per millimetre. */
const MM = 72 / 25.4
/** Drawing units (CSS px) to points: the map at 100 %. */
export const PX_TO_PT = 0.75

const PAPERS: Record<Exclude<Paper, 'fit'>, [number, number]> = {
  a3: [297, 420],
  a4: [210, 297],
  a5: [148, 210],
  letter: [215.9, 279.4],
  legal: [215.9, 355.6],
}

const HEADER_PT = 22
const FOOTER_PT = 18
const FONT = 'Inter'
const FAMILY = '"Inter Variable", Inter, sans-serif'

/** Page size in points; `wide` picks landscape when the orientation is automatic. */
export function paperSize(paper: Exclude<Paper, 'fit'>, orientation: Orientation, wide: boolean): { w: number; h: number } {
  const [a, b] = PAPERS[paper]
  const landscape = orientation === 'landscape' || (orientation === 'auto' && wide)
  return landscape ? { w: b * MM, h: a * MM } : { w: a * MM, h: b * MM }
}

/** A page before numbering: size in points and SVG content. */
export interface Page {
  w: number
  h: number
  body: string
}

export function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** What is inside the outer `<svg>` element. */
function inner(svg: string): string {
  return svg.slice(svg.indexOf('>') + 1, svg.lastIndexOf('</svg>'))
}

export function textEl(x: number, y: number, s: string, size: number, opts: { weight?: number; fill?: string; anchor?: string; italic?: boolean } = {}) {
  return `<text x="${x.toFixed(2)}" y="${y.toFixed(2)}" font-family='${FAMILY}' font-size="${size}" font-weight="${opts.weight ?? 400}" font-variation-settings="'wght' ${opts.weight ?? 400}"${opts.italic ? ' font-style="italic"' : ''} fill="${opts.fill ?? '#1f2328'}"${opts.anchor ? ` text-anchor="${opts.anchor}"` : ''}>${esc(s)}</text>`
}

/** The map of one sheet as one page (fit) or several (tile). */
export function mapPages(drawing: SheetDrawing, title: string, setup: PageSetup): Page[] {
  const m = setup.marginMm * MM
  const head = setup.header ? HEADER_PT : 0
  const foot = setup.header ? FOOTER_PT : 0
  const content = inner(drawing.svg)
  const wide = drawing.width >= drawing.height
  const nested = (x: number, y: number, w: number, h: number, vb: string) =>
    `<svg x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" viewBox="${vb}" preserveAspectRatio="xMidYMid meet" overflow="hidden">${content}</svg>`
  const header = (w: number) => (setup.header ? textEl(m, m + 12, title, 11, { weight: 600, fill: '#57606a' }) + `<line x1="${m}" y1="${m + HEADER_PT - 5}" x2="${w - m}" y2="${m + HEADER_PT - 5}" stroke="#d0d7de" stroke-width="0.5"/>` : '')

  if (setup.paper === 'fit') {
    const w = drawing.width * PX_TO_PT + 2 * m
    const h = drawing.height * PX_TO_PT + 2 * m + head + foot
    return [{ w, h, body: header(w) + nested(m, m + head, drawing.width * PX_TO_PT, drawing.height * PX_TO_PT, `0 0 ${drawing.width} ${drawing.height}`) }]
  }
  const { w, h } = paperSize(setup.paper, setup.orientation, wide)
  const aw = w - 2 * m
  const ah = h - 2 * m - head - foot
  if (setup.mapMode === 'fit') {
    return [{ w, h, body: header(w) + nested(m, m + head, aw, ah, `0 0 ${drawing.width} ${drawing.height}`) }]
  }
  // Tiles at 100 %: each page shows a window of the drawing.
  const tw = aw / PX_TO_PT
  const th = ah / PX_TO_PT
  const cols = Math.max(1, Math.ceil(drawing.width / tw - 0.02))
  const rows = Math.max(1, Math.ceil(drawing.height / th - 0.02))
  const pages: Page[] = []
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const label = cols * rows > 1 ? `${title} · ${t('export.tile')} ${r + 1}/${c + 1}` : title
      const head2 = setup.header ? textEl(m, m + 12, label, 11, { weight: 600, fill: '#57606a' }) : ''
      // A thin frame shows where tiles meet when glued together.
      pages.push({
        w,
        h,
        body: head2 + nested(m, m + head, aw, ah, `${(c * tw).toFixed(2)} ${(r * th).toFixed(2)} ${tw.toFixed(2)} ${th.toFixed(2)}`) + `<rect x="${m}" y="${m + head}" width="${aw}" height="${ah}" fill="none" stroke="#d0d7de" stroke-width="0.4"/>`,
      })
    }
  }
  return pages
}

/** Adds page numbers and wraps each page as an SVG document (units: points). */
export function finishPages(pages: Page[], setup: PageSetup, docTitle: string): string[] {
  const m = setup.marginMm * MM
  return pages.map((p, i) => {
    const foot = setup.header
      ? textEl(m, p.h - m, docTitle, 8, { fill: '#8c959f' }) + textEl(p.w - m, p.h - m, `${i + 1} / ${pages.length}`, 8, { fill: '#8c959f', anchor: 'end' })
      : ''
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${p.w.toFixed(2)}" height="${p.h.toFixed(2)}" viewBox="0 0 ${p.w.toFixed(2)} ${p.h.toFixed(2)}"><rect width="100%" height="100%" fill="#ffffff"/>${p.body}${foot}</svg>`
  })
}

// ---------- detail pages ----------

interface DetailInput {
  doc: Document
  sheets: Sheet[]
  /** Only this branch (on the first sheet). */
  branch: string | null
  content: ExportContent
  setup: PageSetup
  measure: MeasureFn
}

/** A drawn checkbox (the text fonts have no box glyphs). */
type Check = 'open' | 'done' | null

function checkbox(x: number, baseline: number, size: number, check: Exclude<Check, null>): string {
  const s = size * 0.78
  const y = baseline - s * 0.92
  const tick = check === 'done' ? `<path d="M${x + s * 0.2},${y + s * 0.52} L${x + s * 0.42},${y + s * 0.75} L${x + s * 0.82},${y + s * 0.25}" fill="none" stroke="#1f2328" stroke-width="${(size / 10).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"/>` : ''
  return `<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${s.toFixed(2)}" height="${s.toFixed(2)}" rx="${(s * 0.2).toFixed(2)}" fill="none" stroke="#57606a" stroke-width="${(size / 14).toFixed(2)}"/>${tick}`
}

/** Plain lines of a Markdown note, with bullets and checkboxes kept readable. */
export function noteLines(note: string): { text: string; bold: boolean; indent: number; check: Check }[] {
  return note
    .split('\n')
    .map((raw) => {
      const indent = Math.floor((raw.match(/^\s*/)?.[0].length ?? 0) / 2)
      let line = raw.trim()
      let bold = false
      let check: Check = null
      const box = /^[-*+]\s+\[([ xX])\]\s+/.exec(line)
      if (box) {
        check = box[1] === ' ' ? 'open' : 'done'
        line = line.slice(box[0].length)
      }
      const h = /^#{1,6}\s+(.*)$/.exec(line)
      if (h) {
        line = h[1]
        bold = true
      }
      line = line
        .replace(/^[-*+]\s+/, '• ')
        .replace(/\[([^\]]*)\]\(([^)]*)\)/g, '$1 ($2)')
        .replace(/(\*\*|__)(.*?)\1/g, '$2')
        .replace(/(\*|_)(.*?)\1/g, '$2')
        .replace(/`([^`]*)`/g, '$1')
      return { text: line, bold, indent, check }
    })
}

/** Greedy word wrap to `width` points. */
export function wrap(text: string, width: number, font: string, measure: MeasureFn): string[] {
  const out: string[] = []
  for (const para of text.split('\n')) {
    let line = ''
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word
      if (measure(next, font) <= width || !line) {
        // A single word longer than the line is cut by characters.
        if (!line && measure(word, font) > width) {
          let part = ''
          for (const ch of word) {
            if (measure(part + ch, font) > width && part) {
              out.push(part)
              part = ''
            }
            part += ch
          }
          line = part
        } else line = next
      } else {
        out.push(line)
        line = word
      }
    }
    out.push(line)
  }
  return out
}

/** Topics in reading order with their depth. */
function outline(sheet: Sheet, roots: string[], content: ExportContent): { n: Node; depth: number }[] {
  const out: { n: Node; depth: number }[] = []
  const walk = (id: string, depth: number) => {
    const n = sheet.nodes[id]
    if (!n) return
    out.push({ n, depth })
    if (content.collapsed || !n.collapsed) n.children.forEach((c) => walk(c, depth + 1))
  }
  roots.forEach((r) => walk(r, 0))
  return out
}

/** Pages listing every topic with the chosen details (notes, tasks, people, …). */
export function detailPages({ doc, sheets, branch, content, setup, measure }: DetailInput): Page[] {
  const paper = setup.paper === 'fit' ? 'a4' : setup.paper
  const { w, h } = paperSize(paper, setup.orientation === 'landscape' ? 'landscape' : 'portrait', false)
  const m = setup.marginMm * MM
  const top = m + (setup.header ? HEADER_PT : 0)
  const bottom = h - m - (setup.header ? FOOTER_PT : 0)
  const pages: Page[] = []
  let body = ''
  let y = top
  const newPage = () => {
    if (body) pages.push({ w, h, body })
    body = ''
    y = top
  }
  const ensure = (need: number) => {
    if (y + need > bottom && y > top) newPage()
  }
  const lines = (text: string, x: number, size: number, opts: { weight?: number; fill?: string; italic?: boolean; check?: Check } = {}) => {
    const font = cssFont(FONT, size, opts.weight ?? 400, !!opts.italic)
    const lh = size * 1.35
    const shift = opts.check ? size * 1.15 : 0
    wrap(text, w - m - x - shift, font, measure).forEach((l, i) => {
      ensure(lh)
      y += lh
      if (i === 0 && opts.check) body += checkbox(x, y - lh * 0.25, size, opts.check)
      body += textEl(x + shift, y - lh * 0.25, l, size, opts)
    })
  }
  const people = (ids: string[]) =>
    ids
      .map((id) => doc.people[id])
      .filter(Boolean)
      .map((p) => (p.role ? `${p.name} (${p.role})` : p.name))
      .join(', ')

  for (const sheet of sheets) {
    const roots = branch && sheet === sheets[0] && sheet.nodes[branch] ? [branch] : sheet.roots
    ensure(40)
    if (y > top) y += 10
    lines(`${t('export.details')}: ${sheet.name}`, m, 15, { weight: 700 })
    y += 6
    for (const { n, depth } of outline(sheet, roots, content)) {
      const x = m + Math.min(depth, 6) * 14
      const size = depth === 0 ? 13 : depth === 1 ? 11.5 : 10.5
      const check: Check = content.tasks && n.task ? (n.task.status === 'done' ? 'done' : 'open') : null
      ensure(size * 3)
      y += depth <= 1 ? 6 : 2
      lines(n.text.replace(/\n/g, ' '), x, size, { weight: depth <= 1 ? 650 : 500, check })
      const dx = x + 10
      const meta = (s: string) => lines(s, dx, 8.5, { fill: '#57606a' })
      if (content.tasks && n.task) {
        const k = n.task
        const parts = [t(`status.${k.status}`)]
        if (k.start) parts.push(`${t('details.start')}: ${k.start}`)
        if (k.due) parts.push(`${t('details.due')}: ${k.due}`)
        if (k.priority != null) parts.push(`${t('details.priority')}: ${k.priority}`)
        if (k.progress != null) parts.push(`${t('details.progress')}: ${k.progress} %`)
        if (k.assignees.length) parts.push(`${t('details.assignees')}: ${people(k.assignees)}`)
        meta(parts.join(' · '))
      }
      if (content.people && n.owners.length) meta(`${t('details.owners')}: ${people(n.owners)}`)
      if (content.people && n.people.length) meta(`${t('details.people')}: ${people(n.people)}`)
      if (content.tags && n.tags.length) meta(n.tags.map((g) => `#${g}`).join('  '))
      if (content.links && n.links.length) {
        const ls = n.links.map((l) => {
          if (l.target.type === 'url') return l.title ? `${l.title} (${l.target.url})` : l.target.url
          const tgt = l.target
          const name = tgt.type === 'node' ? doc.sheets.find((s) => s.id === tgt.sheet)?.nodes[tgt.node]?.text : doc.sheets.find((s) => s.id === tgt.sheet)?.name
          return `→ ${l.title || name || ''}`
        })
        meta(`${t('details.links')}: ${ls.join(', ')}`)
      }
      if (content.notes && n.note.trim()) {
        y += 2
        for (const l of noteLines(n.note.trim())) {
          if (!l.text) {
            y += 4
            continue
          }
          lines(l.text, dx + l.indent * 10, 9.5, { weight: l.bold ? 650 : 400, check: l.check })
        }
      }
      if (content.attachments && n.attachments.length) {
        for (const a of n.attachments) {
          if (a.kind === 'image' && a.width && a.height) {
            const k = Math.min(1, 220 / a.width, 160 / a.height, (w - m - dx) / a.width)
            const iw = a.width * k
            const ih = a.height * k
            ensure(ih + 8)
            y += 4
            body += `<image href="asset:${esc(a.asset)}" x="${dx.toFixed(2)}" y="${y.toFixed(2)}" width="${iw.toFixed(2)}" height="${ih.toFixed(2)}" preserveAspectRatio="xMidYMid meet"/>`
            y += ih
            lines(a.file_name, dx, 8, { fill: '#8c959f', italic: true })
          } else {
            meta(`${t('export.file')}: ${a.file_name}`)
          }
        }
      }
    }
  }
  newPage()
  return pages
}
