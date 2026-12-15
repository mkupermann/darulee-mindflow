import { describe, expect, it } from 'vitest'
import { DEFAULT_LAYOUT, parseLayout, replaceLines, toggleCheck, makeTasks } from './editing'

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

describe('making tasks from marked text', () => {
  const text = '# Plan\n\nWir müssen das Angebot einholen und prüfen.\n- Lieferant fragen\n  * Preise vergleichen\n- [ ] schon Aufgabe\n\nSchluss'
  const at = (part: string) => [text.indexOf(part), text.indexOf(part) + part.length] as const

  it('turns whole marked lines into check boxes and keeps list items where they are', () => {
    const [from] = at('- Lieferant')
    const [, to] = at('schon Aufgabe')
    const made = makeTasks(text, from, to)
    expect(made.text).toBe('# Plan\n\nWir müssen das Angebot einholen und prüfen.\n- [ ] Lieferant fragen\n  * [ ] Preise vergleichen\n- [ ] schon Aufgabe\n\nSchluss')
    // The new lines are marked afterwards.
    expect(made.text.slice(made.start, made.end)).toBe('- [ ] Lieferant fragen\n  * [ ] Preise vergleichen\n- [ ] schon Aufgabe')
  })

  it('makes the line with the caret a task, and plain text a list item', () => {
    const caret = text.indexOf('Schluss') + 3
    expect(makeTasks(text, caret, caret).text.endsWith('\n- [ ] Schluss')).toBe(true)
    // Empty lines stay empty.
    const [from] = at('- [ ] schon')
    expect(makeTasks(text, from, text.length).text).toBe(text.replace('\nSchluss', '\n- [ ] Schluss'))
  })

  it('makes a task of its own from words marked inside a line, below that line', () => {
    const [from, to] = at('Angebot einholen')
    const made = makeTasks(text, from, to)
    expect(made.text).toBe(text.replace('prüfen.\n', 'prüfen.\n- [ ] Angebot einholen\n'))
    expect(made.text.slice(made.start, made.end)).toBe('- [ ] Angebot einholen')
  })

  it('leaves the text alone when there is nothing to make a task of', () => {
    expect(makeTasks('a\n\nb', 2, 2)).toEqual({ text: 'a\n\nb', start: 2, end: 2 })
    expect(makeTasks('', 0, 0).text).toBe('')
  })
})
