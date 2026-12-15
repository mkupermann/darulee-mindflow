import { api } from '../api'
import { buildScene, nodeSizes, withDescendants, shapeSizes } from '../canvas/scene'
import { measureWithCanvas } from '../canvas/text'
import type { DocState } from '../generated/DocState'
import type { ExportContent } from '../generated/ExportContent'
import type { NodeSize } from '../generated/NodeSize'
import type { Point } from '../generated/Point'
import type { Sheet } from '../generated/Sheet'
import { locale } from '../i18n'
import { detailPages, finishPages, mapPages, type Page, type PageSetup } from './pages'
import { drawSheet } from './render'

export type ExportFormat = 'pdf' | 'png' | 'jpg' | 'svg' | 'markdown' | 'html' | 'opml' | 'freemind' | 'text' | 'bpmn' | 'archimate' | 'pptx'

/** Formats written from the outline, not from the drawing. */
export const isOutlineFormat = (f: ExportFormat) => f === 'markdown' || f === 'html' || f === 'opml' || f === 'freemind' || f === 'text' || f === 'bpmn' || f === 'archimate' || f === 'pptx'
export type ExportScope = 'sheet' | 'all' | 'branch' | 'selection'

export interface ExportSettings {
  format: ExportFormat
  scope: ExportScope
  setup: PageSetup
  /** PDF: map pages and/or detail pages. */
  map: boolean
  details: boolean
  content: ExportContent
  /** PNG/JPG without paper: pixels per drawing unit. */
  scale: number
  /** PNG/JPG on paper: dots per inch. */
  dpi: number
  quality: number
  transparent: boolean
}

export const DEFAULT_SETTINGS: ExportSettings = {
  format: 'pdf',
  scope: 'sheet',
  setup: { paper: 'a4', orientation: 'auto', marginMm: 12, mapMode: 'fit', header: true },
  map: true,
  details: true,
  content: { notes: true, attachments: true, tasks: true, people: true, links: true, tags: true, collapsed: true },
  scale: 2,
  dpi: 300,
  quality: 90,
  transparent: false,
}

export const EXTENSIONS: Record<ExportFormat, string> = { pdf: 'pdf', png: 'png', jpg: 'jpg', svg: 'svg', markdown: 'md', html: 'html', opml: 'opml', freemind: 'mm', text: 'txt', bpmn: 'bpmn', archimate: 'xml', pptx: 'pptx' }

export interface ExportContext {
  doc: DocState
  sheet: Sheet
  /** Routes of the current sheet (others are asked for). */
  routes: Record<string, Point[]>
  /** Topic whose branch is exported with scope `branch`. */
  focused: string | null
  /** Topics exported with scope `selection` (drawing formats only). */
  selected?: string[]
}

export function sheetsFor(s: ExportSettings, ctx: ExportContext): Sheet[] {
  return s.scope === 'all' && !['png', 'jpg', 'svg', 'freemind', 'bpmn'].includes(s.format) ? ctx.doc.document.sheets : [ctx.sheet]
}

async function drawing(sheet: Sheet, s: ExportSettings, ctx: ExportContext) {
  const resolved = ctx.doc.resolved[sheet.id]
  const scene = buildScene(sheet, resolved, measureWithCanvas)
  const routes = sheet.id === ctx.sheet.id ? ctx.routes : await api.routes(sheet.id, shapeSizes(scene)).catch(() => ({}))
  const picked = (ctx.selected ?? []).filter((id) => sheet.nodes[id])
  const only =
    s.scope === 'branch' && ctx.focused && sheet.nodes[ctx.focused]
      ? withDescendants(sheet, [ctx.focused])
      : s.scope === 'selection' && picked.length
        ? new Set(picked)
        : null
  return drawSheet({
    sheet,
    scene,
    edgeStyles: resolved?.edges ?? {},
    frameStyles: resolved?.frames ?? {},
    layout: sheet.layout,
    routes,
    transparent: s.transparent && s.format === 'png',
    only,
  })
}

/** The pages (PDF) or the single page (images on paper), as SVG documents in points. */
export async function buildPages(s: ExportSettings, ctx: ExportContext): Promise<string[]> {
  const sheets = sheetsFor(s, ctx)
  const pages: Page[] = []
  if (s.map || s.format !== 'pdf') {
    for (const sheet of sheets) {
      const d = await drawing(sheet, s, ctx)
      if (d) pages.push(...mapPages(d, sheet.name, s.setup))
    }
  }
  // The detail pages list whole sheets or a branch; with a selection only the picture is exported.
  if (s.format === 'pdf' && s.details && s.scope !== 'selection') {
    pages.push(
      ...detailPages({
        doc: ctx.doc.document,
        sheets,
        branch: s.scope === 'branch' ? ctx.focused : null,
        content: s.content,
        setup: s.setup,
        measure: measureWithCanvas,
      }),
    )
  }
  return finishPages(pages, s.setup, ctx.doc.document.title || ctx.sheet.name)
}

/** Writes the export to `path`; returns the files written. */
export async function runExport(s: ExportSettings, ctx: ExportContext, path: string): Promise<string[]> {
  const sheets = sheetsFor(s, ctx)
  if (s.format === 'bpmn' || s.format === 'archimate') {
    // The model with its diagram: needs the drawn sizes, and for BPMN the routed lines.
    const chosen = (s.format === 'bpmn' ? [ctx.sheet] : s.scope === 'all' ? ctx.doc.document.sheets : [ctx.sheet]).filter((x) => x.kind === s.format)
    if (!chosen.length) throw new Error('empty')
    const sizes: Record<string, NodeSize> = {}
    for (const sheet of chosen) Object.assign(sizes, nodeSizes(buildScene(sheet, ctx.doc.resolved[sheet.id], measureWithCanvas)))
    return (await api.exportFile({ format: s.format, path, sheets: chosen.map((x) => x.id), sizes, routes: s.format === 'bpmn' ? ctx.routes : {}, locale })).files
  }
  if (isOutlineFormat(s.format)) {
    // The HTML page shows each sheet's map above its outline; a presentation
    // puts it on the title slide of each sheet.
    const pages: string[] = []
    if ((s.format === 'html' && s.map) || s.format === 'pptx') {
      for (const sheet of sheets) pages.push((await drawing(sheet, s, ctx))?.svg ?? '')
    }
    return (
      await api.exportFile({
        format: s.format,
        path,
        pages,
        sheets: sheets.map((x) => x.id),
        branch: s.scope === 'branch' ? ctx.focused : null,
        content: s.content,
        locale,
      })
    ).files
  }
  if (s.format === 'pdf') {
    const pages = await buildPages(s, ctx)
    if (!pages.length) throw new Error('empty')
    return (await api.exportFile({ format: 'pdf', path, pages })).files
  }
  // Images and SVG: the map of the current sheet, on paper or as large as it is.
  if (s.setup.paper !== 'fit' && s.format !== 'svg') {
    const [page] = await buildPages({ ...s, setup: { ...s.setup, mapMode: 'fit' } }, ctx)
    if (!page) throw new Error('empty')
    return (await api.exportFile({ format: s.format, path, svg: page, scale: s.dpi / 72, quality: s.quality })).files
  }
  const d = await drawing(ctx.sheet, s, ctx)
  if (!d) throw new Error('empty')
  return (await api.exportFile({ format: s.format, path, svg: d.svg, scale: s.scale, quality: s.quality })).files
}

export const EXPORT_STORAGE = 'mindmap.export'

export function loadSettings(): ExportSettings {
  try {
    const saved = JSON.parse(localStorage.getItem(EXPORT_STORAGE) ?? 'null') as Partial<ExportSettings> | null
    if (!saved) return DEFAULT_SETTINGS
    return {
      ...DEFAULT_SETTINGS,
      ...saved,
      setup: { ...DEFAULT_SETTINGS.setup, ...saved.setup },
      content: { ...DEFAULT_SETTINGS.content, ...saved.content },
    }
  } catch {
    return DEFAULT_SETTINGS
  }
}
