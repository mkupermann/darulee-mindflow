import { describe, expect, it } from 'vitest'
import { ancestors, canMove, freeName, inMovedFolder, movedName, noteTree, parentOf, visibleRows } from './tree'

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

describe('files and moving in the note tree', () => {
  const files = [
    { name: 'Projekte/Angebot/Vertrag.pdf', kind: 'pdf', modified_ms: 0, size: 1 },
    { name: 'Logo.svg', kind: 'image', modified_ms: 0, size: 1 },
    { name: 'Medien/Film.mp4', kind: 'video', modified_ms: 0, size: 1 },
  ]
  const tree = noteTree(notes, folders, files)

  it('lists files after the notes of their folder and counts them', () => {
    const rows = visibleRows(tree, new Set())
    const angebot = rows.filter((r) => r.depth === 2).map((r) => `${r.kind}:${r.name}`)
    expect(angebot).toEqual(['note:Angebot', 'note:Preis', 'file:Vertrag.pdf'])
    expect(rows.at(-1)).toEqual({ kind: 'file', name: 'Logo.svg', path: 'Logo.svg', depth: 0, fileKind: 'image' })
    // A folder that holds only a file is shown as well.
    expect(rows.find((r) => r.path === 'Medien')).toMatchObject({ kind: 'folder', count: 1 })
    expect(rows.find((r) => r.path === 'Projekte')).toMatchObject({ count: 4 })
  })

  it('names what is moved into a folder', () => {
    expect(movedName('Projekte/Angebot/Preis', 'Archiv')).toBe('Archiv/Preis')
    expect(movedName('Projekte/Angebot', '')).toBe('Angebot')
    expect(parentOf('Projekte/Angebot/Preis')).toBe('Projekte/Angebot')
    expect(parentOf('Start')).toBe('')
  })

  it('knows where something may be dropped', () => {
    // Not where it already is.
    expect(canMove('note', 'Projekte/Übersicht', 'Projekte')).toBe(false)
    expect(canMove('note', 'Projekte/Übersicht', 'projekte')).toBe(false)
    expect(canMove('note', 'Projekte/Übersicht', '')).toBe(true)
    expect(canMove('note', 'Start', '')).toBe(false)
    // A folder neither into itself nor into a folder below it.
    expect(canMove('folder', 'Projekte', 'Projekte')).toBe(false)
    expect(canMove('folder', 'Projekte', 'Projekte/Angebot')).toBe(false)
    expect(canMove('folder', 'Projekte/Angebot', 'Archiv')).toBe(true)
    expect(canMove('folder', 'Projekte', 'Projekte 2')).toBe(true)
  })

  it('finds a free name for something new', () => {
    expect(freeName('Neuer Ordner', ['Archiv'])).toBe('Neuer Ordner')
    expect(freeName('Neuer Ordner', ['neuer ordner', 'Neuer Ordner 2'])).toBe('Neuer Ordner 3')
  })

  it('renames what lies in a moved folder', () => {
    expect(inMovedFolder('Projekte/Angebot/Preis', 'projekte', 'Archiv/Alt')).toBe('Archiv/Alt/Angebot/Preis')
    expect(inMovedFolder('Projekte 2/Preis', 'Projekte', 'Archiv')).toBeNull()
    expect(inMovedFolder('Start', 'Projekte', 'Archiv')).toBeNull()
  })
})
