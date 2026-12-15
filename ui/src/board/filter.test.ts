import { describe, expect, it } from 'vitest'
import type { Document } from '../generated/Document'
import type { Node } from '../generated/Node'
import type { Task } from '../generated/Task'
import { matches, parseQuery } from '../knowledge/query'
import { activeChips, boardChips, clearChips, isBoard, toggleChip } from './filter'

const task = (assignees: string[]): Task => ({ status: 'open', priority: null, progress: null, start: null, due: null, completed: null, assignees })

const node = (id: string, parent: string | null, children: string[], extra: Partial<Node> = {}): Node => ({
  id, parent, children, text: id, position: { x: 0, y: 0 }, collapsed: false, pinned: false, kind: null, size: null, note_ref: null, ink: [], page: null, note_ink: [], study: false, cards: [], reviews: {}, task: null, column_status: null, people: [], owners: [],
  links: [], attachments: [], spans: [], note: '', table: null, tags: [], properties: [], template: null, style: {}, ...extra,
})

const doc: Document = {
  title: '', theme: 'classic', templates: {}, default_templates: {},
  people: {
    p1: { id: 'p1', name: 'Anna Schmidt', email: '', role: '', color: '' },
    p2: { id: 'p2', name: 'Ben', email: '', role: '', color: '' },
    p3: { id: 'p3', name: 'Zoë Unbeteiligt', email: '', role: '', color: '' },
  },
  sheets: [
    {
      id: 's', name: 'S', kind: 'mindmap', style: {}, layout: 'tree_down', edges: {}, frames: {}, strokes: [], layers: [],
      roots: ['board'],
      nodes: {
        board: node('board', null, ['todo']),
        todo: node('todo', 'board', ['a', 'b', 'c', 'd'], { column_status: 'open' }),
        a: node('a', 'todo', [], { tags: ['Konzept'], task: task(['p1']) }),
        b: node('b', 'todo', [], { tags: ['einkauf', 'konzept'], task: task(['p2']) }),
        c: node('c', 'todo', [], { tags: ['Neue Märkte'], people: ['p1'] }),
        d: node('d', 'todo', [], { owners: ['p2'] }),
      },
    },
    { id: 'plain', name: 'P', kind: 'mindmap', style: {}, layout: 'mindmap', edges: {}, frames: {}, strokes: [], layers: [], roots: ['r'], nodes: { r: node('r', null, [], { tags: ['anderes'] }) } },
  ],
}
const [sheet, plain] = doc.sheets

const hits = (query: string) => Object.values(sheet.nodes).filter((n) => matches(n, parseQuery(query), doc)).map((n) => n.id)

describe('search terms with alternatives', () => {
  it('matches any of the tags in one term, and all terms', () => {
    expect(hits('#konzept')).toEqual(['a', 'b'])
    expect(hits('#konzept,neue')).toEqual(['a', 'b', 'c'])
    expect(hits('#konzept #einkauf')).toEqual(['b'])
    expect(hits('#"neue märkte"')).toEqual(['c'])
    expect(hits('#"neue märkte",einkauf')).toEqual(['b', 'c'])
  })

  it('matches any of the people in one term', () => {
    expect(hits('@anna')).toEqual(['a', 'c'])
    expect(hits('@anna,ben')).toEqual(['a', 'b', 'c', 'd'])
    expect(hits('@"anna schmidt"')).toEqual(['a', 'c'])
    expect(hits('@anna,ben #einkauf')).toEqual(['b'])
  })

  it('still reads quoted words as before', () => {
    expect(parseQuery('"neue märkte" budget').words).toEqual(['neue markte', 'budget'])
  })
})

describe('the filter bar', () => {
  it('is shown on sheets with a status column', () => {
    expect(isBoard(sheet)).toBe(true)
    expect(isBoard(plain)).toBe(false)
  })

  it('offers the tags and people found on the sheet, sorted, each once', () => {
    expect(boardChips(doc, sheet)).toEqual({
      tags: ['einkauf', 'Konzept', 'Neue Märkte'],
      people: [
        { id: 'p1', name: 'Anna Schmidt' },
        { id: 'p2', name: 'Ben' },
      ],
    })
  })

  it('adds a chip to the search and takes it out again', () => {
    let q = toggleChip('', 'tag', 'Konzept')
    expect(q).toBe('#konzept')
    q = toggleChip(q, 'tag', 'Neue Märkte')
    expect(q).toBe('#konzept,"neue märkte"')
    q = toggleChip(q, 'person', 'Anna Schmidt')
    expect(q).toBe('#konzept,"neue märkte" @"anna schmidt"')
    expect(activeChips(q)).toEqual({ tags: ['konzept', 'neue markte'], people: ['anna schmidt'] })
    expect(hits(q)).toEqual(['a', 'c'])
    q = toggleChip(q, 'tag', 'Konzept')
    expect(q).toBe('#"neue märkte" @"anna schmidt"')
    q = toggleChip(q, 'tag', 'Neue Märkte')
    expect(q).toBe('@"anna schmidt"')
    expect(toggleChip(q, 'person', 'Anna Schmidt')).toBe('')
  })

  it('keeps what else was typed into the search', () => {
    expect(toggleChip('budget ist:offen', 'person', 'Ben')).toBe('budget ist:offen @ben')
    expect(toggleChip('budget @ben ist:offen', 'person', 'Ben')).toBe('budget ist:offen')
    // A typed term counts as chosen when it names the chip exactly.
    expect(activeChips('#Konzept @BEN').tags).toEqual(['konzept'])
    expect(toggleChip('#Konzept x', 'tag', 'konzept')).toBe('x')
    expect(clearChips('budget #a,b @"anna schmidt" ist:offen #c')).toBe('budget ist:offen')
  })
})
