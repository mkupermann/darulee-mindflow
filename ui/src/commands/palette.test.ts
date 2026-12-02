import { describe, expect, it } from 'vitest'
import { filterActions, type Action } from './palette'

const a = (id: string, label: string, extra: Partial<Action> = {}): Action => ({ id, label, run: () => {}, ...extra })
const actions = [
  a('save', 'Sichern'),
  a('note', 'Notiz hinzufügen', { keywords: 'note' }),
  a('attach', 'Datei oder Bild anhängen', { keywords: 'image anhang' }),
  a('undo', 'Rückgängig', { disabled: true }),
  a('theme', 'Farbschema: Nacht'),
]

describe('command palette filter', () => {
  it('lists enabled actions without a query', () => {
    expect(filterActions(actions, '').map((x) => x.id)).toEqual(['save', 'note', 'attach', 'theme'])
  })
  it('matches words in any order, accents and keywords included', () => {
    expect(filterActions(actions, 'bild datei').map((x) => x.id)).toEqual(['attach'])
    expect(filterActions(actions, 'anhangen').map((x) => x.id)).toEqual(['attach'])
    expect(filterActions(actions, 'image').map((x) => x.id)).toEqual(['attach'])
    expect(filterActions(actions, 'nacht').map((x) => x.id)).toEqual(['theme'])
  })
  it('hides disabled actions and ranks label prefixes first', () => {
    expect(filterActions(actions, 'rück')).toEqual([])
    expect(filterActions([a('x', 'Format: Notiz'), a('y', 'Notiz zeigen')], 'notiz').map((x) => x.id)).toEqual(['y', 'x'])
  })
})
