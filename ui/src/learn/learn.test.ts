import { describe, expect, it } from 'vitest'
import type { StudyCard } from '../generated/StudyCard'
import { cardPages, counts, sessionCards, today } from './learn'

const card = (card: string, status: string, due = ''): StudyCard => ({
  sheet: 's', node: 'n', card, kind: 'own', path: 'A › B', front: `Frage ${card}`, back: 'Antwort', status,
  review: due ? { due, interval: 1, ease: 2.5, reps: 1, lapses: 0, last: due } : null,
})

describe('learning session', () => {
  it('asks what is due first (longest overdue first), then new cards, never later ones', () => {
    const cards = [card('n1', 'new'), card('d2', 'due', '2026-12-01'), card('l', 'later', '2027-01-01'), card('d1', 'due', '2026-11-20')]
    expect(sessionCards(cards, false).map((c) => c.card)).toEqual(['d1', 'd2', 'n1'])
    expect(counts(cards)).toEqual({ due: 2, fresh: 1, later: 1 })
    const many = Array.from({ length: 50 }, (_, i) => card(`n${i}`, 'new'))
    expect(sessionCards(many, false)).toHaveLength(20)
    const mixed = sessionCards(cards, true, () => 0)
    expect(mixed.map((c) => c.card).sort()).toEqual(['d1', 'd2', 'n1'])
    expect(mixed.map((c) => c.card)).not.toEqual(['d1', 'd2', 'n1'])
  })

  it('formats today in local time', () => {
    expect(today(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05')
  })

  it('lays out fold cards, four per page', () => {
    const pages = cardPages(Array.from({ length: 9 }, (_, i) => card(`c${i}`, 'new')), (t) => t.length * 5)
    expect(pages).toHaveLength(3)
    expect(pages[0].body.match(/Frage c/g)).toHaveLength(4)
    expect(pages[0].body).toContain('A › B')
  })
})
