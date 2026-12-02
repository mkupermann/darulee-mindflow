import type { Table } from '../generated/Table'
import { t } from '../i18n'

export const MAX_ROWS = 100
export const MAX_COLUMNS = 20

const clamp = (n: number, max: number) => Math.max(0, Math.min(max, n))

/** A new empty row before row `at` (at the end when `at` is the row count). */
export function insertRow(table: Table, at: number): Table {
  if (table.rows.length >= MAX_ROWS) return table
  const rows = [...table.rows]
  rows.splice(clamp(at, rows.length), 0, Array.from({ length: table.rows[0]?.length ?? 1 }, () => ''))
  return { ...table, rows }
}

/** Without row `at`; the last remaining row stays. */
export function removeRow(table: Table, at: number): Table {
  if (table.rows.length <= 1 || at < 0 || at >= table.rows.length) return table
  return { ...table, rows: table.rows.filter((_, r) => r !== at) }
}

/** A new empty column before column `at`. */
export function insertColumn(table: Table, at: number): Table {
  const width = table.rows[0]?.length ?? 0
  if (width >= MAX_COLUMNS) return table
  return { ...table, rows: table.rows.map((r) => [...r.slice(0, clamp(at, width)), '', ...r.slice(clamp(at, width))]) }
}

/** Without column `at`; the last remaining column stays. */
export function removeColumn(table: Table, at: number): Table {
  const width = table.rows[0]?.length ?? 0
  if (width <= 1 || at < 0 || at >= width) return table
  return { ...table, rows: table.rows.map((r) => r.filter((_, c) => c !== at)) }
}

/** A new table: a title row and two empty rows. */
export function newTable(): Table {
  return { header: true, rows: [[`${t('table.column')} 1`, `${t('table.column')} 2`, `${t('table.column')} 3`], ['', '', ''], ['', '', '']] }
}

/**
 * The table with `text` written from cell (row, column) on. Text with tabs or
 * line breaks, as copied from a spreadsheet, fills a block and grows the table.
 */
export function writeCells(table: Table, row: number, column: number, text: string): Table {
  const block = /[\t\n]/.test(text) ? text.replace(/\r/g, '').replace(/\n$/, '').split('\n').map((l) => l.split('\t')) : [[text]]
  const height = Math.min(MAX_ROWS, Math.max(table.rows.length, row + block.length))
  const width = Math.min(MAX_COLUMNS, Math.max(table.rows[0]?.length ?? 0, column + Math.max(...block.map((l) => l.length))))
  const rows = Array.from({ length: height }, (_, r) => Array.from({ length: width }, (_, c) => table.rows[r]?.[c] ?? ''))
  block.forEach((line, dr) => line.forEach((cell, dc) => row + dr < height && column + dc < width && (rows[row + dr][column + dc] = cell.trim())))
  return { ...table, rows }
}
