import type { Table } from '../generated/Table'
import { t } from '../i18n'
import { useState } from 'react'
import { insertColumn, insertRow, MAX_COLUMNS, MAX_ROWS, removeColumn, removeRow, writeCells } from './table'

interface Props {
  table: Table
  /** The topic's text, for the names of the cells. */
  title: string
  onChange: (table: Table | null) => void
}

/** Edits the cells of a topic's table and its size. */
export function TableEditor({ table, title, onChange }: Props) {
  const columns = table.rows[0]?.length ?? 0
  // The cell worked in last; rows and columns are added and removed there.
  const [at, setAt] = useState<{ r: number; c: number } | null>(null)
  const row = Math.min(at?.r ?? table.rows.length - 1, table.rows.length - 1)
  const column = Math.min(at?.c ?? columns - 1, columns - 1)
  const commit = (r: number, c: number, value: string) => {
    if (value !== table.rows[r][c]) onChange(writeCells(table, r, c, value))
  }
  return (
    <div className="table-editor">
      <label className="export-check">
        <input type="checkbox" checked={table.header} onChange={(e) => onChange({ ...table, header: e.target.checked })} />
        {t('table.header')}
      </label>
      <div className="table-grid" role="grid" aria-label={`${t('table.title')}: ${title}`} style={{ gridTemplateColumns: `repeat(${columns}, minmax(64px, 1fr))` }}>
        {table.rows.map((row, r) =>
          row.map((cell, c) => (
            <input
              key={`${r}-${c}-${cell}`}
              role="gridcell"
              className={table.header && r === 0 ? 'head' : undefined}
              aria-label={`${t('table.row')} ${r + 1}, ${t('table.column')} ${c + 1}`}
              defaultValue={cell}
              onFocus={() => setAt({ r, c })}
              onBlur={(e) => commit(r, c, e.target.value)}
              onPaste={(e) => {
                const text = e.clipboardData.getData('text/plain')
                // A block copied from a spreadsheet fills the cells from here on.
                if (!/[\t\n]/.test(text.replace(/\n$/, ''))) return
                e.preventDefault()
                onChange(writeCells(table, r, c, text))
              }}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
                e.preventDefault()
                const cells = [...(e.currentTarget.parentElement?.querySelectorAll<HTMLInputElement>('input') ?? [])]
                const next = cells[(r + (e.key === 'ArrowUp' ? -1 : 1)) * columns + c]
                if (next) next.focus()
                else e.currentTarget.blur()
              }}
            />
          )),
        )}
      </div>
      <p className="muted small table-where" role="status">
        {t('table.where')} {t('table.row')} {row + 1}, {t('table.column')} {column + 1}
      </p>
      <div className="row table-tools">
        <button className="mini" disabled={table.rows.length >= MAX_ROWS} onClick={() => onChange(insertRow(table, row))}>
          {t('table.rowAbove')}
        </button>
        <button className="mini" disabled={table.rows.length >= MAX_ROWS} onClick={() => onChange(insertRow(table, row + 1))}>
          {t('table.rowBelow')}
        </button>
        <button className="mini" disabled={table.rows.length <= 1} onClick={() => onChange(removeRow(table, row))}>
          {t('table.rowRemove')}
        </button>
      </div>
      <div className="row table-tools">
        <button className="mini" disabled={columns >= MAX_COLUMNS} onClick={() => onChange(insertColumn(table, column))}>
          {t('table.columnLeft')}
        </button>
        <button className="mini" disabled={columns >= MAX_COLUMNS} onClick={() => onChange(insertColumn(table, column + 1))}>
          {t('table.columnRight')}
        </button>
        <button className="mini" disabled={columns <= 1} onClick={() => onChange(removeColumn(table, column))}>
          {t('table.columnRemove')}
        </button>
      </div>
      <div className="row table-tools">
        <button className="mini danger" onClick={() => onChange(null)}>
          {t('table.remove')}
        </button>
      </div>
      <p className="muted small">{t('table.hint')}</p>
    </div>
  )
}
