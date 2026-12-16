import { describe, expect, it } from 'vitest'
import type { Document } from '../generated/Document'
import type { Node } from '../generated/Node'
import type { Task } from '../generated/Task'
import { matches, parseQuery } from '../knowledge/query'
import { activeChips, boardChips, clearChips, isBoard, tagGroups, toggleChip } from './filter'

const task = (assignees: string[]): Task => ({ status: 'open', priority: null, progress: null, start: null, due: null, completed: null, assignees, project: '', subject: '' })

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
    expect(boardChips(doc, sheet)).toMatchObject({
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
    expect(q).toBe('#konzept #"neue märkte"')
    q = toggleChip(q, 'person', 'Anna Schmidt')
    expect(q).toBe('#konzept #"neue märkte" @"anna schmidt"')
    expect(activeChips(q)).toEqual({ tags: ['konzept', 'neue markte'], people: ['anna schmidt'], projects: [], subjects: [] })
    expect(hits(q)).toEqual([])
    q = toggleChip(q, 'tag', 'Konzept')
    expect(q).toBe('#"neue märkte" @"anna schmidt"')
    q = toggleChip(q, 'tag', 'Neue Märkte')
    expect(q).toBe('@"anna schmidt"')
    expect(toggleChip(q, 'person', 'Anna Schmidt')).toBe('')
  })

  it('combines tags: a card has to carry every chosen tag', () => {
    const q = toggleChip(toggleChip('', 'tag', 'Konzept'), 'tag', 'einkauf')
    expect(q).toBe('#konzept #einkauf')
    expect(hits(q)).toEqual(['b'])
    // People stay alternatives.
    expect(toggleChip(toggleChip('', 'person', 'Ben'), 'person', 'Anna Schmidt')).toBe('@ben,"anna schmidt"')
  })

  it('reads tags of one kind ("Status: …") as alternatives, kinds combine', () => {
    let q = toggleChip('', 'tag', 'Bug')
    q = toggleChip(q, 'tag', 'Wichtigkeit: Blocker')
    expect(q).toBe('#bug #"wichtigkeit: blocker"')
    q = toggleChip(q, 'tag', 'Status: Offen')
    q = toggleChip(q, 'tag', 'Wichtigkeit: Major')
    expect(q).toBe('#bug #"wichtigkeit: blocker","wichtigkeit: major" #"status: offen"')
    q = toggleChip(q, 'tag', 'Wichtigkeit: Blocker')
    expect(q).toBe('#bug #"wichtigkeit: major" #"status: offen"')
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

describe('chips for project and subject', () => {
  const planned: Document = structuredClone(doc)
  planned.sheets[0].nodes.a.task = { ...task(['p1']), project: 'Haus am See', subject: 'Finanzen' }
  planned.sheets[0].nodes.b.task = { ...task(['p2']), project: 'Umzug' }

  it('are the projects and subjects of the tasks on the sheet', () => {
    const chips = boardChips(planned, planned.sheets[0])
    expect([chips.projects, chips.subjects]).toEqual([['Haus am See', 'Umzug'], ['Finanzen']])
  })

  it('write a term into the search and take it out again', () => {
    const one = toggleChip('', 'project', 'Haus am See', 'projekt')
    expect(one).toBe('projekt:"haus am see"')
    expect(activeChips(one).projects).toEqual(['haus am see'])
    const two = toggleChip(`#konzept ${one}`, 'project', 'Umzug', 'projekt')
    expect(two).toBe('#konzept projekt:"haus am see" projekt:umzug')
    expect(Object.values(planned.sheets[0].nodes).filter((n) => matches(n, parseQuery(two), planned)).map((n) => n.id)).toEqual(['a', 'b'])
    // Written in the other language it is the same chip.
    expect(toggleChip('project:umzug @ben', 'project', 'Umzug', 'projekt')).toBe('@ben')
    expect(toggleChip(one, 'subject', 'Finanzen', 'thema')).toBe('projekt:"haus am see" thema:finanzen')
    expect(clearChips('wort #a @b projekt:x thema:"y z" ist:offen')).toBe('wort ist:offen')
  })
})

describe('pick lists of the filter bar', () => {
  it('gives tags of one kind their own list, named after the kind', () => {
    expect(tagGroups(['Bug', 'Prio: High', 'Status: Offen', 'prio: Low', 'Task', 'Status: Test Dispatch'])).toEqual([
      { kind: null, tags: [{ tag: 'Bug', label: 'Bug' }, { tag: 'Task', label: 'Task' }] },
      { kind: 'Prio', tags: [{ tag: 'Prio: High', label: 'High' }, { tag: 'prio: Low', label: 'Low' }] },
      { kind: 'Status', tags: [{ tag: 'Status: Offen', label: 'Offen' }, { tag: 'Status: Test Dispatch', label: 'Test Dispatch' }] },
    ])
    expect(tagGroups(['a'])).toEqual([{ kind: null, tags: [{ tag: 'a', label: 'a' }] }])
    expect(tagGroups([])).toEqual([])
  })
})
