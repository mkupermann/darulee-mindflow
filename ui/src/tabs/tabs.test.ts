import { describe, expect, it } from 'vitest'
import { afterClosing, parseNoteTabs, stepTab, tabKey, tabsFor, withNote } from './tabs'

const sheets = [
  { id: 'a', name: 'Plan', kind: 'mindmap' },
  { id: 'b', name: 'Prozess', kind: 'bpmn' },
]

describe('tabs', () => {
  it('sheets first, then open notes with their short name', () => {
    const tabs = tabsFor(sheets, ['Projekte/Angebot', 'Ideen'])
    expect(tabs.map(tabKey)).toEqual(['sheet:a', 'sheet:b', 'note:Projekte/Angebot', 'note:Ideen'])
    expect(tabs[2].name).toBe('Angebot')
  })

  it('stepping wraps around in both directions', () => {
    const tabs = tabsFor(sheets, ['Ideen'])
    expect(stepTab(tabs, 'sheet:a', 1)?.id).toBe('b')
    expect(stepTab(tabs, 'note:Ideen', 1)?.id).toBe('a')
    expect(stepTab(tabs, 'sheet:a', -1)?.id).toBe('Ideen')
    expect(stepTab(tabs, 'gone', 1)?.id).toBe('a')
    expect(stepTab([], null, 1)).toBeNull()
  })

  it('a note is listed once; closing moves to the neighbour', () => {
    expect(withNote(['A'], 'A')).toEqual(['A'])
    expect(withNote(['A'], 'B')).toEqual(['A', 'B'])
    const tabs = tabsFor(sheets, ['A', 'B'])
    expect(afterClosing(tabs, 'note:A')?.id).toBe('B')
    expect(afterClosing(tabs, 'note:B')?.id).toBe('A')
    expect(afterClosing(tabs, 'note:X')).toBeNull()
  })

  it('stored tabs are read as far as they are valid', () => {
    expect(parseNoteTabs('["A","A"," ",3,"B"]')).toEqual(['A', 'B'])
    expect(parseNoteTabs('{broken')).toEqual([])
    expect(parseNoteTabs(null)).toEqual([])
  })
})
