import { describe, expect, it } from 'vitest'
import { DEFAULT_LAYOUT, parseLayout, replaceLines, toggleCheck } from './editing'

describe('editing a note by line', () => {
  const text = '# Titel\n\nZeile eins\nZeile zwei\n\n- [ ] offen\n- [x] fertig'

  it('replaces a paragraph by more or fewer lines', () => {
    expect(replaceLines(text, 2, 2, 'Neu')).toBe('# Titel\n\nNeu\n\n- [ ] offen\n- [x] fertig')
    expect(replaceLines(text, 0, 1, '# Titel\n\nEinleitung')).toBe('# Titel\n\nEinleitung\n\nZeile eins\nZeile zwei\n\n- [ ] offen\n- [x] fertig')
  })

  it('ticks and clears check boxes, leaving other lines alone', () => {
    expect(toggleCheck(text, 5)).toBe(text.replace('- [ ] offen', '- [x] offen'))
    expect(toggleCheck(text, 6)).toBe(text.replace('- [x] fertig', '- [ ] fertig'))
    expect(toggleCheck(text, 2)).toBe(text)
    expect(toggleCheck(text, 99)).toBe(text)
  })

  it('the layout is read as far as it is valid', () => {
    expect(parseLayout('{"list":900,"split":0.1,"mode":"preview"}')).toEqual({ list: 480, split: 0.2, mode: 'preview' })
    expect(parseLayout('{broken')).toEqual(DEFAULT_LAYOUT)
    expect(parseLayout(null)).toEqual(DEFAULT_LAYOUT)
  })
})
