import { describe, expect, it } from 'vitest'
import { finishPages, mapPages, noteLines, paperSize, wrap, type PageSetup } from './pages'

const measure = (text: string) => text.length * 5
const setup: PageSetup = { paper: 'a4', orientation: 'auto', marginMm: 10, mapMode: 'fit', header: true }
const drawing = (width: number, height: number) => ({ svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="10" height="10"/></svg>`, width, height })

describe('export pages', () => {
  it('knows paper sizes and turns wide maps to landscape', () => {
    const p = paperSize('a4', 'auto', false)
    expect(Math.round(p.w)).toBe(595)
    expect(Math.round(p.h)).toBe(842)
    expect(Math.round(paperSize('a4', 'auto', true).w)).toBe(842)
    expect(Math.round(paperSize('a3', 'portrait', true).w)).toBe(842)
  })

  it('fits the map on one page or tiles it at full size', () => {
    expect(mapPages(drawing(3000, 1000), 'Blatt', setup)).toHaveLength(1)
    const tiles = mapPages(drawing(3000, 1000), 'Blatt', { ...setup, mapMode: 'tile' })
    // A4 landscape at 100 %: about 1050 × 680 px usable per page.
    expect(tiles.length).toBe(3 * 2)
    expect(tiles[1].body).toContain('viewBox="')
    const fit = mapPages(drawing(400, 200), 'B', { ...setup, paper: 'fit' })[0]
    expect(fit.w).toBeCloseTo(400 * 0.75 + 2 * 10 * (72 / 25.4))
  })

  it('numbers pages and makes standalone SVG documents', () => {
    const pages = finishPages(mapPages(drawing(400, 200), 'B', setup), setup, 'Doc')
    expect(pages[0]).toMatch(/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" width="841.89"/)
    expect(pages[0]).toContain('>1 / 1</text>')
    expect(finishPages(mapPages(drawing(400, 200), 'B', { ...setup, header: false }), { ...setup, header: false }, 'Doc')[0]).not.toContain('1 / 1')
  })

  it('wraps words and cuts overlong ones', () => {
    expect(wrap('aa bb cc', 25, '', measure)).toEqual(['aa bb', 'cc'])
    expect(wrap('abcdefghij', 25, '', measure)).toEqual(['abcde', 'fghij'])
  })

  it('reads notes as plain lines with drawn checkboxes', () => {
    expect(noteLines('# Ziel\n- [x] fertig\n- [ ] offen\n  - **fett** [Link](https://a.b)')).toEqual([
      { text: 'Ziel', bold: true, indent: 0, check: null },
      { text: 'fertig', bold: false, indent: 0, check: 'done' },
      { text: 'offen', bold: false, indent: 0, check: 'open' },
      { text: '• fett Link (https://a.b)', bold: false, indent: 1, check: null },
    ])
  })
})
