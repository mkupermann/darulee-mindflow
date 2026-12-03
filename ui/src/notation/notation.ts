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
  // On a mind map two elements of the same notation get that notation's default relationship.
  const kinds = [source, target].map((id) => (id && sheet.nodes[id]?.kind) || '')
  const shared = (['bpmn', 'archimate'] as const).find((n) => kinds.every((k) => k.startsWith(`${n}.`)))
  const notation = notationOf(sheet) ?? shared ?? null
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

/** Free space kept between a new element and its neighbours, so connections are not stubs. */
export const GAP = 80

/** Small elements (events, gateways) carry their name below; it needs room too. */
const LABEL_ROOM = { x: 110, y: 26 }

/**
 * A free spot near `at`: moves right in small steps until the element and its
 * name are clear of everything else, then to the next row. With `maxX` (the
 * right edge of what is visible) it wraps there instead of leaving the view.
 */
export function freeSpot(sheet: Sheet, at: Vec, w = 130, h = 60, maxX = Infinity, sizeOf?: (id: string) => Vec | undefined): Vec {
  const box = (s: Vec) => (s.x < 70 ? { x: Math.max(s.x, LABEL_ROOM.x), y: s.y + LABEL_ROOM.y } : s)
  const mine = box({ x: w, y: h })
  const taken = (p: Vec) =>
    Object.values(sheet.nodes).some((n) => {
      // Topics without a fixed size (mind map topics) are as large as they are drawn.
      const raw = n.size ?? sizeOf?.(n.id) ?? { x: 100, y: 60 }
      // Large containers are surfaces to place things on, not obstacles.
      if (raw.x * raw.y > 6 * w * h && raw.x * raw.y > 40000) return false
      const s = box(raw)
      // Room for a line that can be seen and grabbed between neighbours.
      return Math.abs(n.position.x - p.x) < (s.x + mine.x) / 2 + GAP && Math.abs(n.position.y - p.y) < (s.y + mine.y) / 2 + 24
    })
  const limit = Math.max(at.x, maxX - w / 2)
  for (let row = 0; row < 40; row++) {
    for (let x = at.x; x <= limit && x < at.x + 4000; x += 20) {
      const p = { x, y: at.y + row * 20 }
      if (!taken(p)) return p
    }
  }
  return at
}

/** German words for the standard's English element names, so "Akteur" finds "Business Actor". */
const GERMAN_TERMS: [string, string][] = [
  ['Business', 'geschäft'],
  ['Application', 'anwendung applikation'],
  ['Technology', 'technologie technik'],
  ['Data', 'daten'],
  ['Actor', 'akteur'],
  ['Role', 'rolle'],
  ['Collaboration', 'kollaboration zusammenarbeit'],
  ['Interface', 'schnittstelle'],
  ['Process', 'prozess'],
  ['Function', 'funktion'],
  ['Interaction', 'interaktion'],
  ['Event', 'ereignis'],
  ['Service', 'dienst'],
  ['Object', 'objekt'],
  ['Contract', 'vertrag'],
  ['Representation', 'darstellung repräsentation'],
  ['Product', 'produkt'],
  ['Component', 'komponente'],
  ['Node', 'knoten'],
  ['Device', 'gerät'],
  ['Path', 'pfad'],
  ['Network', 'netzwerk netz'],
  ['Artifact', 'artefakt'],
  ['Equipment', 'ausrüstung anlage'],
  ['Facility', 'einrichtung standort'],
  ['Material', 'material'],
  ['Stakeholder', 'interessent beteiligter'],
  ['Driver', 'treiber'],
  ['Assessment', 'bewertung'],
  ['Goal', 'ziel'],
  ['Outcome', 'ergebnis'],
  ['Principle', 'prinzip grundsatz'],
  ['Requirement', 'anforderung'],
  ['Constraint', 'einschränkung randbedingung'],
  ['Meaning', 'bedeutung'],
  ['Value', 'wert'],
  ['Resource', 'ressource'],
  ['Capability', 'fähigkeit'],
  ['ValueStream', 'wertstrom'],
  ['CourseOfAction', 'maßnahme handlungsoption'],
  ['WorkPackage', 'arbeitspaket'],
  ['Deliverable', 'liefergegenstand ergebnis'],
  ['Gap', 'lücke'],
  ['Location', 'ort standort'],
  ['Grouping', 'gruppierung gruppe'],
  ['Junction', 'verknüpfung'],
  ['System', 'system'],
]

/**
 * How well an element fits a palette search, lower is better; null when it
 * does not match. A name that is the search, or starts with it, comes before
 * one that only contains every word somewhere ("End event" must not list
 * the intermediate events first because the German name contains "end").
 */
export function searchRank(e: { kind: string; label_de: string; label_en: string }, query: string): number | null {
  const q = query.trim().toLowerCase()
  if (!q) return 0
  const words = q.split(/\s+/)
  const all = searchText(e)
  if (!words.every((w) => all.includes(w))) return null
  const labels = [e.label_en, e.label_de].map((l) => l.toLowerCase())
  if (labels.some((l) => l === q)) return 0
  if (labels.some((l) => l.startsWith(q))) return 1
  if (labels.some((l) => l.includes(q))) return 2
  if (labels.some((l) => words.every((w) => new RegExp(`(^|[^\\p{L}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'u').test(l)))) return 3
  return 4
}

/** Everything a palette search may match for an element, in lower case. */
export function searchText(e: { kind: string; label_de: string; label_en: string }): string {
  const type = e.kind.split('.').slice(1).join('.')
  const german = e.kind.startsWith('archimate.') ? GERMAN_TERMS.filter(([en]) => type.includes(en)).map(([, de]) => de) : []
  return [e.label_de, e.label_en, e.kind, ...german].join(' ').toLowerCase()
}
