import { describe, expect, it } from 'vitest'
import type { Document } from '../generated/Document'
import type { Node } from '../generated/Node'
import { indent, moveAmongSiblings, outdent, outlineRows } from '../ops'
import { parseBlocks } from './markdownRender'
import { matches, normalize, parseQuery, search, withAncestors } from './query'

const node = (id: string, parent: string | null, children: string[], extra: Partial<Node> = {}): Node => ({
  id, parent, children, text: id, position: { x: 0, y: 0 }, collapsed: false, pinned: false, kind: null, size: null, note_ref: null, study: false, cards: [], reviews: {}, task: null, people: [], links: [],
  attachments: [], spans: [], note: '', tags: [], template: null, style: {}, ...extra,
})

const doc: Document = {
  title: '',
  theme: 'classic',
  templates: {},
  default_templates: {},
  people: { p1: { id: 'p1', name: 'Anna Schmidt', email: '', role: '', color: '' } },
  sheets: [
    {
      id: 's', name: 'S', kind: 'mindmap', style: {}, layout: 'free', edges: {}, frames: {},
      roots: ['root'],
      nodes: {
        root: node('root', null, ['a', 'b', 'c']),
        a: node('a', 'root', ['a1'], { text: 'Neue Märkte', tags: ['Wichtig', 'Q1'], note: 'Siehe **Studie**' }),
        a1: node('a1', 'a', [], { text: 'Straße bauen', task: { status: 'open', priority: 1, progress: null, start: null, due: '2026-12-01', assignees: ['p1'] } }),
        b: node('b', 'root', [], { text: 'Budget', task: { status: 'done', priority: null, progress: 100, start: null, due: '2026-12-01', assignees: [] } }),
        c: node('c', 'root', [], { text: 'Team', people: ['p1'], task: { status: 'in_progress', priority: null, progress: 10, start: null, due: '2026-12-05', assignees: [] } }),
      },
    },
  ],
}
const sheet = doc.sheets[0]
const hits = (q: string, now = '2026-12-02') => search(doc, parseQuery(q), now).map((h) => h.node)

describe('query language', () => {
  it('normalizes case, accents and ß', () => {
    expect(normalize('Straße MÄRKTE')).toBe('strasse markte')
  })
  it('parses all term kinds, also in German', () => {
    const q = parseQuery('#wich @anna ist:aufgabe fällig:überfällig "neue märkte" foo')
    expect(q.tags).toEqual(['wich'])
    expect(q.people).toEqual(['anna'])
    expect([...q.is]).toEqual(['task'])
    expect(q.due).toBe('overdue')
    expect(q.words).toEqual(['neue markte', 'foo'])
  })
  it('searches titles, notes and tags without accents', () => {
    expect(hits('markte')).toEqual(['a'])
    expect(hits('studie')).toEqual(['a'])
    expect(hits('strasse')).toEqual(['a1'])
    expect(hits('#q1')).toEqual(['a'])
  })
  it('filters by people, by first or last name', () => {
    expect(hits('@anna')).toEqual(['a1', 'c'])
    expect(hits('@schm')).toEqual(['a1', 'c'])
  })
  it('filters tasks by state and due date', () => {
    expect(hits('ist:aufgabe')).toEqual(['a1', 'b', 'c'])
    expect(hits('is:open')).toEqual(['a1', 'c'])
    expect(hits('ist:erledigt')).toEqual(['b'])
    expect(hits('fällig:überfällig')).toEqual(['a1'])
    expect(hits('due:week')).toEqual(['c'])
    expect(hits('due:today', '2026-12-05')).toEqual(['c'])
    expect(hits('@anna fällig:woche')).toEqual(['c'])
  })
  it('combines terms with AND and keeps ancestors for filtering', () => {
    expect(hits('ist:notiz #wichtig')).toEqual(['a'])
    expect(matches(sheet.nodes.b, parseQuery('budget team'), doc)).toBe(false)
    expect([...withAncestors(sheet, ['a1'])].sort()).toEqual(['a', 'a1', 'root'])
  })
})

describe('markdown', () => {
  it('parses headings, paragraphs and lists', () => {
    const blocks = parseBlocks('# Titel\nZeile eins\nZeile zwei\n\n- [x] fertig\n- [ ] offen\n- normal\n\n1. eins\n2. zwei')
    expect(blocks.map((b) => b.kind)).toEqual(['h', 'p', 'ul', 'ol'])
    expect(blocks[1]).toEqual({ kind: 'p', text: 'Zeile eins Zeile zwei' })
    expect(blocks[2]).toEqual({ kind: 'ul', items: [{ text: 'fertig', checked: true }, { text: 'offen', checked: false }, { text: 'normal', checked: null }] })
  })
})

describe('outline editing', () => {
  it('indents under the previous sibling and outdents after the parent', () => {
    expect(indent(sheet, 'b')).toEqual({ type: 'reparent_node', sheet: 's', node: 'b', parent: 'a', index: 1 })
    expect(indent(sheet, 'a')).toBeNull()
    expect(outdent(sheet, 'a1')).toEqual({ type: 'reparent_node', sheet: 's', node: 'a1', parent: 'root', index: 1 })
    expect(outdent(sheet, 'root')).toBeNull()
  })
  it('moves among siblings', () => {
    expect(moveAmongSiblings(sheet, 'b', -1)).toMatchObject({ index: 0 })
    expect(moveAmongSiblings(sheet, 'c', 1)).toBeNull()
  })
  it('lists rows in reading order and skips collapsed subtrees', () => {
    expect(outlineRows(sheet).map((r) => `${r.depth}${r.id}`)).toEqual(['0root', '1a', '2a1', '1b', '1c'])
    const collapsed = { ...sheet, nodes: { ...sheet.nodes, a: { ...sheet.nodes.a, collapsed: true } } }
    expect(outlineRows(collapsed).map((r) => r.id)).toEqual(['root', 'a', 'b', 'c'])
  })
})
