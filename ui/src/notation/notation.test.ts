import { describe, expect, it } from 'vitest'
import { searchRank } from './notation'

const el = (label_en: string, label_de: string, kind = 'bpmn.x') => ({ kind, label_en, label_de })

describe('palette search', () => {
  it('a name that is the search comes before names that only contain its words', () => {
    const end = el('End event', 'Endereignis', 'bpmn.end')
    const inter = el('Intermediate event (catching): Message', 'Zwischenereignis (eintretend): Nachricht', 'bpmn.intermediate_catch.message')
    expect(searchRank(end, 'End event')).toBe(0)
    expect(searchRank(inter, 'End event')).toBeGreaterThan(searchRank(end, 'End event')!)
    expect(searchRank(end, 'end')).toBe(1)
    expect(searchRank(el('Task', 'Aufgabe'), 'gateway')).toBeNull()
    expect(searchRank(el('Task', 'Aufgabe'), '')).toBe(0)
  })

  it('German names are found as well', () => {
    expect(searchRank(el('End event', 'Endereignis'), 'endereignis')).toBe(0)
  })
})
