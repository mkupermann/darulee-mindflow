import { describe, expect, it } from 'vitest'
import { applyFormat, FORMATS, type FormatKind } from './format'

/** Applies a format to the text between `[` and `]` (or at `|`) and shows the result the same way. */
const run = (marked: string, kind: FormatKind) => {
  const caret = marked.indexOf('|')
  const [from, to] = caret >= 0 ? [caret, caret] : [marked.indexOf('['), marked.indexOf(']') - 1]
  const text = marked.replace(/[[\]|]/g, '')
  const r = applyFormat(text, from, to, kind, { column: 'Spalte', text: 'Text' })
  return r.start === r.end ? `${r.text.slice(0, r.start)}|${r.text.slice(r.start)}` : `${r.text.slice(0, r.start)}[${r.text.slice(r.start, r.end)}]${r.text.slice(r.end)}`
}

describe('formatting marked text in a note', () => {
  it('wraps the marked words and takes the marks away again', () => {
    expect(run('ein [wichtiges] Wort', 'bold')).toBe('ein **[wichtiges]** Wort')
    expect(run('ein **[wichtiges]** Wort', 'bold')).toBe('ein [wichtiges] Wort')
    // Marked together with its marks, it is the same.
    expect(applyFormat('ein **wichtiges** Wort', 4, 17, 'bold', { column: '', text: '' }).text).toBe('ein wichtiges Wort')
    expect(run('[a]', 'italic')).toBe('*[a]*')
    expect(run('[a]', 'strike')).toBe('~~[a]~~')
    expect(run('[a]', 'mark')).toBe('==[a]==')
    expect(run('[a]', 'code')).toBe('`[a]`')
    expect(run('[a]', 'math')).toBe('$[a]$')
    // Bold inside italic is not mistaken for italic.
    expect(run('**[a]**', 'italic')).toBe('***[a]***')
  })

  it('leaves spaces at the ends of the marked text outside the marks', () => {
    expect(run('ein[ Wort ]hier', 'bold')).toBe('ein **[Wort]** hier')
  })

  it('with nothing marked, puts the caret between the marks', () => {
    expect(run('Text |', 'bold')).toBe('Text **|**')
    expect(run('Text **|**', 'bold')).toBe('Text |')
  })

  it('turns the marked lines into headings, lists, boxes and quotes, and back', () => {
    expect(run('Titel|', 'h1')).toBe('# Titel|')
    expect(run('# Titel|', 'h2')).toBe('## Titel|')
    expect(run('## Titel|', 'h2')).toBe('Titel|')
    expect(run('### Titel|', 'text')).toBe('Titel|')
    expect(run('[eins\nzwei\n\ndrei]', 'ul')).toBe('[- eins\n- zwei\n\n- drei]')
    expect(run('[- eins\n- zwei]', 'ol')).toBe('[1. eins\n2. zwei]')
    expect(run('[1. eins\n2. zwei]', 'check')).toBe('[- [ ] eins\n- [ ] zwei]')
    // (Boxes are written with the signs the helper marks with, so these two go without it.)
    const boxes = '- [x] eins\n- [ ] zwei'
    expect(applyFormat(boxes, 0, boxes.length, 'check', { column: '', text: '' }).text).toBe('eins\nzwei')
    expect(applyFormat('- [ ] eins', 0, 10, 'ul', { column: '', text: '' }).text).toBe('- eins')
    expect(run('[eins\nzwei]', 'quote')).toBe('[> eins\n> zwei]')
    expect(run('[> eins\n> zwei]', 'quote')).toBe('[eins\nzwei]')
    // The indent of a line stays.
    expect(run('  eins|', 'ul')).toBe('  - eins|')
    // Only part of a line marked: the whole line changes.
    expect(run('vor\nein [Wort] hier\nnach', 'h3')).toBe('vor\n[### ein Wort hier]\nnach')
  })

  it('on an empty line starts the list or heading and waits for the text', () => {
    expect(run('|', 'ul')).toBe('- |')
    expect(run('vor\n|', 'check')).toBe('vor\n- [ ] |')
    expect(run('|', 'h1')).toBe('# |')
  })

  it('fences the marked lines as code and takes the fence away again', () => {
    expect(run('vor\n[let a = 1\nlet b = 2]\nnach', 'codeblock')).toBe('vor\n```\n[let a = 1\nlet b = 2]\n```\nnach')
    expect(run('```\n[let a = 1]\n```', 'codeblock')).toBe('[let a = 1]')
    expect(run('|', 'codeblock')).toBe('```\n|\n```')
  })

  it('makes links, with the address or the name marked to be typed over', () => {
    const r = applyFormat('siehe hier', 6, 10, 'link', { column: '', text: 'Text' })
    expect([r.text, r.text.slice(r.start, r.end)]).toEqual(['siehe [hier](https://)', 'https://'])
    const e = applyFormat('', 0, 0, 'link', { column: '', text: 'Text' })
    expect([e.text, e.text.slice(e.start, e.end)]).toEqual(['[Text](https://)', 'Text'])
    const n = applyFormat('siehe Plan', 6, 10, 'notelink', { column: '', text: '' })
    expect(n.text).toBe('siehe [[Plan]]')
    const m = applyFormat('siehe ', 6, 6, 'notelink', { column: '', text: '' })
    expect([m.text, m.start, m.end]).toEqual(['siehe [[]]', 8, 8])
  })

  it('puts a table and a rule on lines of their own, after the line with the caret', () => {
    const table = '| Spalte 1 | Spalte 2 |\n| --- | --- |\n|  |  |'
    const r = applyFormat('vor\nnach', 2, 2, 'table', { column: 'Spalte', text: '' })
    expect(r.text).toBe(`vor\n\n${table}\n\nnach`)
    expect(r.text.slice(r.start, r.end)).toBe('Spalte 1')
    expect(applyFormat('', 0, 0, 'table', { column: 'Spalte', text: '' }).text).toBe(table)
    expect(run('vor|\nnach', 'rule')).toBe('vor\n\n---\n\n|nach')
    expect(run('vor|', 'rule')).toBe('vor\n\n---\n|')
  })

  it('offers every kind once, in groups', () => {
    const kinds = FORMATS.flat().map((f) => f.kind)
    expect(kinds).toEqual(['bold', 'italic', 'strike', 'mark', 'code', 'h1', 'h2', 'h3', 'text', 'ul', 'ol', 'check', 'quote', 'codeblock', 'link', 'notelink', 'table', 'rule', 'math'])
    expect(new Set(kinds).size).toBe(kinds.length)
  })
})
