import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { parseBlocks, parseLocated, renderBlocks, renderInline } from './markdownRender'

const inline = (text: string) => renderToStaticMarkup(createElement('p', null, ...renderInline(text)))
const blocks = (text: string) => renderToStaticMarkup(createElement('div', null, ...renderBlocks(text)))

describe('formulas in notes', () => {
  it('typesets $…$ in running text with KaTeX', () => {
    const html = inline('Softmax: $p_i = e^{z_i}/\\sum_j e^{z_j}$, verschiebungsinvariant')
    expect(html).toContain('class="math"')
    expect(html).toContain('class="katex"')
    expect(html).toContain('<math') // MathML for screen readers
    expect(html).toContain('verschiebungsinvariant')
    expect(html).not.toContain('$')
  })

  it('leaves prices, lone dollars and escaped dollars as text', () => {
    for (const text of ['Kostet 5 $ und 6 $.', 'Von $5 bis $6', 'Nur ein $ hier', 'Ein Dollar: \\$x\\$']) {
      expect(inline(text)).not.toContain('katex')
    }
    expect(inline('Ein Dollar: \\$x\\$')).toBe('<p>Ein Dollar: $x$</p>')
  })

  it('keeps $ inside code and does not read * or _ in a formula as emphasis', () => {
    expect(inline('`echo $HOME$`')).toBe('<p><code>echo $HOME$</code></p>')
    const html = inline('$y^*_t$ und *kursiv*')
    expect(html).toContain('katex')
    expect(html).toContain('<em>kursiv</em>')
  })

  it('parses $$ blocks on one line and over several lines, with their source lines', () => {
    const src = 'Vorher\n\n$$ H(p) = -\\sum_i p_i \\log p_i $$\n\n$$\n\\mathcal L =\n-\\frac1T \\sum_t \\log p\n$$\nNachher'
    expect(parseBlocks(src)).toEqual([
      { kind: 'p', text: 'Vorher' },
      { kind: 'math', tex: 'H(p) = -\\sum_i p_i \\log p_i' },
      { kind: 'math', tex: '\\mathcal L =\n-\\frac1T \\sum_t \\log p' },
      { kind: 'p', text: 'Nachher' },
    ])
    expect(parseLocated(src).map((b) => [b.from, b.to])).toEqual([[0, 1], [2, 3], [4, 8], [8, 9]])
    expect(blocks(src)).toContain('class="math math-display"')
  })

  it('shows an unclosed $$ as text instead of swallowing the rest', () => {
    expect(parseBlocks('$$\nx^2\nweiter')).toEqual([{ kind: 'p', text: '\\$\\$ x^2 weiter' }])
    expect(blocks('$$\nx^2\nweiter')).toBe('<div><p>$$ x^2 weiter</p></div>')
  })

  it('shows a broken formula as red TeX and never as HTML from the note', () => {
    const html = inline('$\\frac{1$ und $\\href{javascript:alert(1)}{x}$ und $<img src=x>$')
    expect(html).toContain('katex-error')
    expect(html).not.toContain('href="javascript')
    expect(html).not.toContain('<img')
  })
})
