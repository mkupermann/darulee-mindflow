import { describe, expect, it } from 'vitest'
import { layoutTable } from '../canvas/scene'
import { FALLBACK_STYLE } from '../canvas/scene'
import { insertColumn, insertRow, MAX_COLUMNS, MAX_ROWS, newTable, removeColumn, removeRow, writeCells } from './table'

const table = { header: true, rows: [['A', 'B'], ['1', '2']] }

describe('writing table cells', () => {
  it('changes one cell and leaves the rest', () => {
    expect(writeCells(table, 1, 0, 'neu').rows).toEqual([['A', 'B'], ['neu', '2']])
    expect(table.rows[1][0]).toBe('1')
  })

  it('fills a block pasted from a spreadsheet and grows the table to fit', () => {
    const out = writeCells(table, 1, 1, 'x\ty\nz\tw\n')
    expect(out.rows).toEqual([['A', 'B', ''], ['1', 'x', 'y'], ['', 'z', 'w']])
    expect(out.header).toBe(true)
  })

  it('never grows past the limits', () => {
    const wide = writeCells(table, 0, 0, Array.from({ length: 40 }, (_, i) => `c${i}`).join('\t'))
    expect(wide.rows[0]).toHaveLength(MAX_COLUMNS)
    const tall = writeCells(table, 0, 0, Array.from({ length: 300 }, (_, i) => `r${i}`).join('\n'))
    expect(tall.rows).toHaveLength(MAX_ROWS)
    expect(tall.rows.every((r) => r.length === 2)).toBe(true)
  })

  it('starts with a heading row and stays rectangular', () => {
    const fresh = newTable()
    expect(fresh.header).toBe(true)
    expect(new Set(fresh.rows.map((r) => r.length)).size).toBe(1)
  })
})

describe('laying out a table', () => {
  const measure = (text: string) => text.length * 7

  it('makes each column as wide as its longest cell', () => {
    const l = layoutTable({ header: false, rows: [['kurz', 'ein längerer Text'], ['x', 'y']] }, FALLBACK_STYLE, measure)
    expect(l.columns[1]).toBeGreaterThan(l.columns[0])
    expect(l.w).toBe(l.columns[0] + l.columns[1])
    expect(l.h).toBe(2 * l.rowH)
  })

  it('shortens very long cells instead of growing without limit', () => {
    const l = layoutTable({ header: false, rows: [['wort '.repeat(200)]] }, FALLBACK_STYLE, measure)
    expect(l.columns[0]).toBeLessThanOrEqual(240)
    // Wrapped, but at most twelve lines; the last one ends in an ellipsis.
    expect(l.rows[0][0].length).toBe(12)
    expect(l.rows[0][0][11].endsWith('…')).toBe(true)
  })

  it('wraps a long cell onto lines and makes its row taller', () => {
    const text = 'Auftrag ist vollständig, Kundennummer und Lieferadresse sind im ERP vorhanden'
    const l = layoutTable({ header: false, rows: [['kurz', text], ['a', 'b']] }, FALLBACK_STYLE, measure)
    const lines = l.rows[0][1]
    expect(lines.length).toBeGreaterThan(1)
    expect(lines.join(' ')).toBe(text)
    expect(l.heights[0]).toBeGreaterThan(l.heights[1])
    expect(l.tops[1]).toBe(l.heights[0])
    expect(l.h).toBe(l.heights[0] + l.heights[1])
  })
})

describe('rows and columns anywhere in the table', () => {
  it('inserts and removes a row at a position', () => {
    expect(insertRow(table, 1).rows).toEqual([['A', 'B'], ['', ''], ['1', '2']])
    expect(insertRow(table, 2).rows).toEqual([['A', 'B'], ['1', '2'], ['', '']])
    expect(removeRow(table, 0).rows).toEqual([['1', '2']])
  })

  it('inserts and removes a column at a position', () => {
    expect(insertColumn(table, 0).rows).toEqual([['', 'A', 'B'], ['', '1', '2']])
    expect(insertColumn(table, 2).rows).toEqual([['A', 'B', ''], ['1', '2', '']])
    expect(removeColumn(table, 1).rows).toEqual([['A'], ['1']])
  })

  it('keeps the last row and column and ignores positions outside', () => {
    const one = { header: false, rows: [['x']] }
    expect(removeRow(one, 0)).toBe(one)
    expect(removeColumn(one, 0)).toBe(one)
    expect(removeRow(table, 9)).toBe(table)
  })
})
