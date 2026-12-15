import { describe, expect, it } from 'vitest'
import type { Document } from '../generated/Document'
import type { Node } from '../generated/Node'
import type { Sheet } from '../generated/Sheet'
import { indent, moveAmongSiblings, outdent, outlineRows } from '../ops'
import { parseBlocks } from './markdownRender'
import { matches, matchesNoteTask, normalize, parseQuery, queryTokens, search, withAncestors } from './query'
import { responsibleFor } from './context'

const node = (id: string, parent: string | null, children: string[], extra: Partial<Node> = {}): Node => ({
  id, parent, children, text: id, position: { x: 0, y: 0 }, collapsed: false, pinned: false, kind: null, size: null, note_ref: null, ink: [], page: null, note_ink: [], study: false, cards: [], reviews: {}, task: null, column_status: null, people: [], owners: [], links: [],
  attachments: [], spans: [], note: '', table: null, tags: [], properties: [], template: null, style: {}, ...extra,
})

const doc: Document = {
  title: '',
  theme: 'classic',
  templates: {},
  default_templates: {},
  people: { p1: { id: 'p1', name: 'Anna Schmidt', email: '', role: '', color: '' } },
  sheets: [
    {
      id: 's', name: 'S', kind: 'mindmap', style: {}, layout: 'free', edges: {}, frames: {}, strokes: [], layers: [],
      roots: ['root'],
      nodes: {
        root: node('root', null, ['a', 'b', 'c']),
        a: node('a', 'root', ['a1'], { text: 'Neue Märkte', tags: ['Wichtig', 'Q1'], note: 'Siehe **Studie**' }),
        a1: node('a1', 'a', [], { text: 'Straße bauen', task: { status: 'open', priority: 1, progress: null, start: null, due: '2026-12-01', completed: null, assignees: ['p1'], project: '', subject: '' } }),
        b: node('b', 'root', [], { text: 'Budget', task: { status: 'done', priority: null, progress: 100, start: null, due: '2026-12-01', completed: null, assignees: [], project: '', subject: '' } }),
        c: node('c', 'root', [], { text: 'Team', people: ['p1'], task: { status: 'in_progress', priority: null, progress: 10, start: null, due: '2026-12-05', completed: null, assignees: [], project: '', subject: '' } }),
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
    expect(q.tags).toEqual([['wich']])
    expect(q.people).toEqual([['anna']])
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
    expect(blocks[2]).toEqual({ kind: 'ul', items: [{ text: 'fertig', checked: true, depth: 0 }, { text: 'offen', checked: false, depth: 0 }, { text: 'normal', checked: null, depth: 0 }] })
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

describe('people responsible for topics and branches', () => {
  const people = { p1: { id: 'p1', name: 'Anna Berg', email: '', role: '', color: '' }, p2: { id: 'p2', name: 'Ben Roth', email: '', role: '', color: '' } }
  const sheet = {
    id: 's', name: 'S', kind: 'mindmap', roots: ['r'], edges: {}, style: {}, layout: 'mindmap', frames: {},
    nodes: {
      r: node('r', null, ['a', 'b']),
      a: node('a', 'r', ['a1', 'a2'], { owners: ['p1'] }),
      a1: node('a1', 'a', []),
      a2: node('a2', 'a', ['a21'], { owners: ['p2'] }),
      a21: node('a21', 'a2', []),
      b: node('b', 'r', []),
    },
  } as unknown as Sheet
  const doc = { title: '', sheets: [sheet], people, theme: 'classic', templates: {}, default_templates: {} } as unknown as Document
  const found = (text: string) => search(doc, parseQuery(text)).map((h) => h.node)

  it('hands responsibility down the branch until a subtopic names its own', () => {
    expect(found('verantwortlich:anna')).toEqual(['a', 'a1'])
    expect(found('owner:ben')).toEqual(['a2', 'a21'])
  })

  it('finds responsible people with @name as well, but only where they are named', () => {
    expect(found('@anna')).toEqual(['a'])
  })

  it('resolves who is responsible for a topic', () => {
    expect(responsibleFor(sheet, 'a1')).toEqual({ owners: ['p1'], from: 'a' })
    expect(responsibleFor(sheet, 'a2')).toEqual({ owners: ['p2'], from: null })
    expect(responsibleFor(sheet, 'b')).toEqual({ owners: [], from: null })
  })
})

describe('markdown blocks know their lines', () => {
  it('paragraphs, headings and lists with their source lines', async () => {
    const { parseLocated } = await import('./markdownRender')
    const located = parseLocated('# Titel\nZeile eins\nZeile zwei\n\n- [x] fertig\n- [ ] offen\n\nSchluss')
    expect(located.map((b) => [b.block.kind, b.from, b.to])).toEqual([
      ['h', 0, 1],
      ['p', 1, 3],
      ['ul', 4, 6],
      ['p', 7, 8],
    ])
    expect(located[2].itemLines).toEqual([4, 5])
  })
})

describe('project and subject of a task', () => {
  const planned: Document = structuredClone(doc)
  planned.sheets[0].nodes.a1.task = { ...planned.sheets[0].nodes.a1.task!, project: 'Haus am See', subject: 'Finanzen' }
  planned.sheets[0].nodes.c.task = { ...planned.sheets[0].nodes.c.task!, project: 'Umzug' }
  const found = (q: string) => search(planned, parseQuery(q), '2026-12-02').map((h) => h.node)

  it('are terms of the search, in both languages, quoted when they have spaces', () => {
    expect(queryTokens('projekt:"Haus am See" thema:finanzen wort')).toEqual(['projekt:"Haus am See"', 'thema:finanzen', 'wort'])
    expect(found('projekt:umzug')).toEqual(['c'])
    expect(found('project:"haus am see"')).toEqual(['a1'])
    expect(found('projekt:haus')).toEqual(['a1'])
    expect(found('thema:finanzen')).toEqual(['a1'])
    expect(found('subject:fin projekt:umzug')).toEqual([])
    // Two projects: one of them.
    expect(found('projekt:umzug projekt:haus')).toEqual(['a1', 'c'])
    expect(found('projekt:keins')).toEqual([])
  })

  it('and a task in a note is found with the same words', () => {
    const line = { text: 'Besuch planen', status: 'open' as const, priority: 2, start: null, due: '2026-12-01', completed: null, people: ['Anna Schmidt'], tags: ['Vertrieb'], project: 'Haus am See', subject: '' }
    const hit = (q: string) => matchesNoteTask(line, parseQuery(q), '2026-12-02')
    expect(['', 'besuch', '#vert', '@anna', '@schmidt', 'ist:aufgabe', 'ist:offen', 'fällig:überfällig', 'projekt:haus', 'besuch @anna #vertrieb projekt:"haus am see"'].filter((q) => !hit(q))).toEqual([])
    expect(['fehlt', '#einkauf', '@ben', 'ist:erledigt', 'ist:notiz', 'fällig:heute', 'projekt:umzug', 'thema:x', 'verantwortlich:anna'].filter(hit)).toEqual([])
    expect(matchesNoteTask({ ...line, status: 'done' }, parseQuery('ist:erledigt'), '2026-12-02')).toBe(true)
  })
})
