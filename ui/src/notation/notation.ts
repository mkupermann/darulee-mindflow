import { isContainer } from '../canvas/scene'
import type { Command } from '../generated/Command'
import type { ElementInfo } from '../generated/ElementInfo'
import type { NotationCatalog } from '../generated/NotationCatalog'
import type { Sheet } from '../generated/Sheet'
import { locale } from '../i18n'

export type Vec = { x: number; y: number }

export const labelOf = (x: { label_de: string; label_en: string }) => (locale === 'de' ? x.label_de : x.label_en)

export function notationOf(sheet: Sheet): 'bpmn' | 'archimate' | null {
  return sheet.kind === 'bpmn' || sheet.kind === 'archimate' ? sheet.kind : null
}

const size = (sheet: Sheet, id: string, catalog: NotationCatalog): Vec => {
  const n = sheet.nodes[id]
  if (n?.size) return n.size
  const info = catalog.elements.find((e) => e.kind === n?.kind)
  return info ? { x: info.width, y: info.height } : { x: 100, y: 60 }
}

/** The pool whose box contains the element's centre. */
export function poolOf(sheet: Sheet, id: string, catalog: NotationCatalog): string | null {
  const n = sheet.nodes[id]
  if (!n) return null
  if (n.kind === 'bpmn.pool') return id
  for (const p of Object.values(sheet.nodes)) {
    if (p.kind !== 'bpmn.pool') continue
    const s = size(sheet, p.id, catalog)
    if (Math.abs(n.position.x - p.position.x) <= s.x / 2 && Math.abs(n.position.y - p.position.y) <= s.y / 2) return p.id
  }
  return null
}

/** The relationship a new line between two elements most likely is. */
export function defaultRelation(sheet: Sheet, source: string, target: string | null, catalog: NotationCatalog): string | null {
  const notation = notationOf(sheet)
  if (notation === 'archimate') return 'archimate.Association'
  if (notation !== 'bpmn') return null
  const loose = (id: string | null) => /^bpmn\.(data_|annotation)/.test((id && sheet.nodes[id]?.kind) || '')
  if (loose(source) || loose(target)) return 'bpmn.association'
  if (target && poolOf(sheet, source, catalog) !== poolOf(sheet, target, catalog)) return 'bpmn.message_flow'
  return 'bpmn.sequence_flow'
}

/**
 * Commands that place a new element: containers go behind what is already
 * there (earlier in the draw order), everything else on top.
 */
export function addElement(sheet: Sheet, info: ElementInfo, id: string, at: Vec, text = labelOf(info)): Command[] {
  const area = info.width * info.height
  const index = isContainer(info.kind)
    ? sheet.roots.filter((r) => {
        const n = sheet.nodes[r]
        return isContainer(n?.kind) && (n.size ? n.size.x * n.size.y : 0) >= area
      }).length
    : sheet.roots.length
  return [
    { type: 'add_node', sheet: sheet.id, node: id, parent: null, index, text, position: at },
    { type: 'set_node_kind', sheet: sheet.id, node: id, kind: info.kind },
    { type: 'set_node_size', sheet: sheet.id, node: id, size: { x: info.width, y: info.height } },
  ]
}

/** A free spot near `at`: steps to the right (then to the next row) until nothing of similar size is in the way. */
export function freeSpot(sheet: Sheet, at: Vec, w = 130, h = 60): Vec {
  const taken = (p: Vec) =>
    Object.values(sheet.nodes).some((n) => {
      const s = n.size ?? { x: 100, y: 60 }
      // Large containers are surfaces to place things on, not obstacles.
      if (s.x * s.y > 6 * w * h) return false
      return Math.abs(n.position.x - p.x) < (s.x + w) / 2 + 10 && Math.abs(n.position.y - p.y) < (s.y + h) / 2 + 10
    })
  for (let i = 0; i < 60; i++) {
    const p = { x: at.x + (i % 5) * (w + 30), y: at.y + Math.floor(i / 5) * (h + 40) }
    if (!taken(p)) return p
  }
  return at
}
