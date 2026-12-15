import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { parseBlocks, parseLocated, renderBlock, renderBlocks } from './markdownRender'

const html = (source: string) => renderToStaticMarkup(renderBlocks(source) as never)

describe('what the preview of a note shows', () => {
  it('struck and marked words', () => {
    expect(html('ein ~~altes~~ und ein ==wichtiges== Wort')).toBe('<p>ein <del>altes</del> und ein <mark>wichtiges</mark> Wort</p>')
    expect(html('==**fett** markiert==')).toBe('<p><mark><strong>fett</strong> markiert</mark></p>')
    // A lone sign stays what it is.
    expect(html('a == b und c ~~ d')).toBe('<p>a == b und c ~~ d</p>')
  })

  it('a quote, with its lines read as one', () => {
    expect(parseLocated('vor\n> eins\n> **zwei**\nnach').map((b) => [b.block.kind, b.from, b.to])).toEqual([['p', 0, 1], ['quote', 1, 3], ['p', 3, 4]])
    expect(html('> eins\n> **zwei**')).toBe('<blockquote><p>eins <strong>zwei</strong></p></blockquote>')
  })

  it('fenced code as it is written, signs and all', () => {
    const source = 'vor\n```js\nconst a = **1**\n\n- [ ] keine Aufgabe\n```\nnach'
    expect(parseLocated(source).map((b) => [b.block.kind, b.from, b.to])).toEqual([['p', 0, 1], ['code', 1, 6], ['p', 6, 7]])
    expect(html(source)).toBe('<p>vor</p><pre><code>const a = **1**\n\n- [ ] keine Aufgabe</code></pre><p>nach</p>')
    // A fence never closed takes the rest.
    expect(parseBlocks('```\noffen')).toEqual([{ kind: 'code', text: 'offen' }])
  })

  it('a table with head, rows and alignment', () => {
    const source = '| Name | Betrag |\n| :--- | ---: |\n| **Anna** | 12 |\n| Ben |\n\nnach'
    expect(parseLocated(source).map((b) => [b.block.kind, b.from, b.to])).toEqual([['table', 0, 4], ['p', 5, 6]])
    expect(html(source)).toBe(
      '<table><thead><tr><th>Name</th><th style="text-align:right">Betrag</th></tr></thead><tbody><tr><td><strong>Anna</strong></td><td style="text-align:right">12</td></tr><tr><td>Ben</td><td style="text-align:right"></td></tr></tbody></table><p>nach</p>',
    )
    // Without the line of dashes it is plain text.
    expect(parseBlocks('| a | b |\n| c | d |').map((b) => b.kind)).toEqual(['p'])
  })

  it('a rule', () => {
    expect(html('vor\n\n---\n\nnach')).toBe('<p>vor</p><hr/><p>nach</p>')
    expect(parseBlocks('- eins\n---').map((b) => b.kind)).toEqual(['ul', 'hr'])
  })
})

describe('lists inside lists', () => {
  const source = '- [ ] Umzug\n  - [x] Kartons\n    - [ ] Etiketten\n  - Wagen\n- [ ] Feier'

  it('keep their steps', () => {
    const block = parseBlocks(source)[0]
    expect(block.kind === 'ul' && block.items.map((i) => [i.text, i.depth])).toEqual([['Umzug', 0], ['Kartons', 1], ['Etiketten', 2], ['Wagen', 1], ['Feier', 0]])
    // Tabs and odd indents count by what is deeper than what, not by spaces.
    const odd = parseBlocks('- a\n\t- b\n   - c\n- d')[0]
    expect(odd.kind === 'ul' && odd.items.map((i) => i.depth)).toEqual([0, 1, 1, 0])
    expect(html('- a\n  - b')).toBe('<ul><li>a</li><li class="sub" style="margin-left:22px">b</li></ul>')
  })

  it('fold: an item with items below it gets a handle, and folded hides them all', () => {
    const block = parseBlocks(source)[0]
    const draw = (folded: number[]) => renderToStaticMarkup(renderBlock(block, 0, undefined, undefined, { folded: new Set(folded), toggle: () => {}, show: 'zeigen', hide: 'verbergen' }) as never)
    const open = draw([])
    expect(open.match(/class="md-fold"/g)?.length).toBe(2)
    expect(open).toContain('aria-expanded="true" aria-label="verbergen: Umzug"')
    expect(open).toContain('Etiketten')
    const folded = draw([0])
    expect(folded).toContain('aria-expanded="false" aria-label="zeigen: Umzug"')
    expect(['Kartons', 'Etiketten', 'Wagen'].filter((x) => folded.includes(x))).toEqual([])
    expect(folded).toContain('Feier')
    // Folding a subtask hides only what is below it.
    expect(['Kartons', 'Wagen'].every((x) => draw([1]).includes(x)) && !draw([1]).includes('Etiketten')).toBe(true)
  })
})
