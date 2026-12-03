import { describe, expect, it } from 'vitest'
import { headingKey, headingsOf, markdownLink, noteUrl, parsePlace, sheetUrl, topicUrl } from './places'

describe('places', () => {
  it('addresses round-trip', () => {
    expect(parsePlace(topicUrl('s1', 'n1'))).toEqual({ kind: 'topic', sheet: 's1', node: 'n1' })
    expect(parsePlace(sheetUrl('s1'))).toEqual({ kind: 'sheet', sheet: 's1' })
    expect(parsePlace(noteUrl('Projekte/Angebot'))).toEqual({ kind: 'note', name: 'Projekte/Angebot', heading: null })
    expect(parsePlace(noteUrl('Angebot', 'Preise & Fristen'))).toEqual({ kind: 'note', name: 'Angebot', heading: 'Preise & Fristen' })
  })

  it('anything else is no place', () => {
    for (const url of ['https://example.org', 'topic:s1', 'topic:/n', 'sheet:', 'note:', 'note:#x', 'map:Plan.mindmap']) expect(parsePlace(url)).toBeNull()
  })

  it('headings of a note, levels one to three', () => {
    expect(headingsOf('# Titel\ntext\n## Teil A  \n#### zu tief\n### Teil B\n#kein')).toEqual([
      { level: 1, text: 'Titel' },
      { level: 2, text: 'Teil A' },
      { level: 3, text: 'Teil B' },
    ])
  })

  it('heading keys ignore case, punctuation and spacing but keep umlauts', () => {
    expect(headingKey('Preise & Fristen')).toBe('preise-fristen')
    expect(headingKey('  Größe: Übersicht!  ')).toBe('größe-übersicht')
    expect(headingKey('Preise &  Fristen')).toBe(headingKey('preise - fristen'))
  })

  it('Markdown links survive brackets and spaces', () => {
    expect(markdownLink('Ziel [neu]', 'topic:a/b')).toBe('[Ziel neu](topic:a/b)')
    expect(markdownLink('Angebot', 'note:Mein Angebot#Teil (A)')).toBe('[Angebot](note:Mein%20Angebot#Teil%20%28A%29)')
    expect(markdownLink('  ', 'sheet:x')).toBe('[sheet:x](sheet:x)')
    expect(parsePlace('note:Mein%20Angebot#Teil%20%28A%29')).toEqual({ kind: 'note', name: 'Mein Angebot', heading: 'Teil (A)' })
    expect(parsePlace('note:100%')).toEqual({ kind: 'note', name: '100%', heading: null })
  })
})
