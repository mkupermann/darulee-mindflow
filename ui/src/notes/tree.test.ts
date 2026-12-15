import { describe, expect, it } from 'vitest'
import { ancestors, noteTree, visibleRows } from './tree'

const notes = ['Start', 'Projekte/Angebot/Preis', 'Projekte/Übersicht', 'projekte/angebot/Angebot', 'Archiv/Alt', 'Zettel'].map((name) => ({ name, modified_ms: 0, size: 0 }))
const folders = ['Archiv', 'Leer', 'Projekte', 'Projekte/Angebot', 'Projekte/Leer innen']

describe('the note folder as a tree', () => {
  const tree = noteTree(notes, folders)

  it('puts folders before notes, each in alphabetical order', () => {
    expect(tree.folders.map((f) => f.name)).toEqual(['Archiv', 'Leer', 'Projekte'])
    expect(tree.notes).toEqual(['Start', 'Zettel'])
    const projekte = tree.folders[2]
    expect(projekte.path).toBe('Projekte')
    expect(projekte.folders.map((f) => f.path)).toEqual(['Projekte/Angebot', 'Projekte/Leer innen'])
    expect(projekte.notes).toEqual(['Projekte/Übersicht'])
  })

  it('shows empty folders and counts the notes below a folder', () => {
    expect(tree.folders[1]).toEqual({ name: 'Leer', path: 'Leer', folders: [], notes: [], count: 0 })
    expect(tree.folders[2].count).toBe(3)
    expect(tree.folders[2].folders[0].count).toBe(2)
  })

  it('takes a folder as one whatever the case of its name in a note', () => {
    // The file system reported "Projekte/Angebot"; a note named with another case belongs there.
    expect(tree.folders[2].folders[0].notes).toEqual(['projekte/angebot/Angebot', 'Projekte/Angebot/Preis'])
  })

  it('makes folders from note names alone when none are reported', () => {
    const bare = noteTree(notes, [])
    expect(bare.folders.map((f) => f.name)).toEqual(['Archiv', 'Projekte'])
    expect(bare.folders[1].folders.map((f) => f.name)).toEqual(['Angebot'])
  })

  it('lists the rows to draw, leaving out what is in a closed folder', () => {
    const rows = visibleRows(tree, new Set(['Projekte/Angebot', 'Archiv']))
    expect(rows.map((r) => `${'  '.repeat(r.depth)}${r.kind === 'folder' ? `[${r.open ? '-' : '+'}] ${r.name} (${r.count})` : r.name}`)).toEqual([
      '[+] Archiv (1)',
      '[-] Leer (0)',
      '[-] Projekte (3)',
      '  [+] Angebot (2)',
      '  [-] Leer innen (0)',
      '  Übersicht',
      'Start',
      'Zettel',
    ])
    expect(rows.find((r) => r.name === 'Übersicht')).toMatchObject({ kind: 'note', path: 'Projekte/Übersicht', depth: 1 })
  })

  it('names the folders a note lies in, outermost first', () => {
    expect(ancestors('Projekte/Angebot/Preis')).toEqual(['Projekte', 'Projekte/Angebot'])
    expect(ancestors('Start')).toEqual([])
  })
})
