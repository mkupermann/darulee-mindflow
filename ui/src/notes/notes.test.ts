import { describe, expect, it } from 'vitest'
import { dailyName, linkAtCaret, noteNameFor, suggest } from './vault'

const notes = ['Strategie', 'Kunden/Mittelstand', 'Ziele', 'Zielgruppe'].map((name) => ({ name, modified_ms: 0, size: 0 }))

describe('note folder helpers', () => {
  it('finds the link being typed', () => {
    expect(linkAtCaret('siehe [[Zie', 11)).toEqual({ start: 8, query: 'Zie' })
    expect(linkAtCaret('siehe [[Ziele]] und', 19)).toBeNull()
    expect(linkAtCaret('ohne Link', 4)).toBeNull()
    expect(linkAtCaret('[[A|ali', 7)).toBeNull()
  })

  it('suggests by start of the name, also inside folders', () => {
    expect(suggest(notes, 'zie')).toEqual(['Ziele', 'Zielgruppe'])
    expect(suggest(notes, 'mittel')).toEqual(['Kunden/Mittelstand'])
    expect(suggest(notes, 'gie')).toEqual(['Strategie'])
    expect(suggest(notes, '')).toHaveLength(4)
  })

  it('makes safe note names', () => {
    expect(noteNameFor('Phase 1: Start/Plan [neu]')).toBe('Phase 1 Start Plan neu')
    expect(noteNameFor('  ..  ')).toBe('Notiz')
    expect(dailyName(new Date(2026, 11, 2), 'Tagesnotizen')).toBe('Tagesnotizen/2026-12-02')
  })
})
