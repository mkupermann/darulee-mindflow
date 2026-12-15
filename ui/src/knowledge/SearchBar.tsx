import { forwardRef, useState } from 'react'
import type { Document } from '../generated/Document'
import { t } from '../i18n'
import type { Hit } from './query'

export type FilterMode = 'off' | 'dim' | 'hide'

interface Props {
  doc: Document
  query: string
  onQuery: (q: string) => void
  mode: FilterMode
  onMode: (m: FilterMode) => void
  hits: Hit[]
  onGo: (hit: Hit) => void
}

/** Search field with result list and filter mode for the canvas. */
export const SearchBar = forwardRef<HTMLInputElement, Props>(function SearchBar({ doc, query, onQuery, mode, onMode, hits, onGo }, ref) {
  const [index, setIndex] = useState(0)
  const [open, setOpen] = useState(false)
  const go = (i: number) => {
    if (!hits.length) return
    const k = ((i % hits.length) + hits.length) % hits.length
    setIndex(k)
    onGo(hits[k])
  }
  const textOf = (h: Hit) => doc.sheets.find((s) => s.id === h.sheet)?.nodes[h.node]?.text ?? ''
  const sheetOf = (h: Hit) => doc.sheets.find((s) => s.id === h.sheet)?.name ?? ''

  return (
    <div className="searchbar" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}>
      <input
        ref={ref}
        type="search"
        aria-label={t('search.label')}
        placeholder={t('search.placeholder')}
        value={query}
        onChange={(e) => {
          onQuery(e.target.value)
          setIndex(0)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            go(e.shiftKey ? index - 1 : open ? index : index + 1)
            setOpen(false)
          } else if (e.key === 'ArrowDown') {
            e.preventDefault()
            setIndex((i) => Math.min(hits.length - 1, i + 1))
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setIndex((i) => Math.max(0, i - 1))
          } else if (e.key === 'Escape') {
            if (query) onQuery('')
            ;(e.target as HTMLInputElement).blur()
          }
        }}
      />
      {query && (
        <span className="hit-count" aria-live="polite">
          {hits.length ? `${Math.min(index + 1, hits.length)}/${hits.length}` : t('search.none')}
        </span>
      )}
      {/* What to do with the rest of the map matters only while something is searched. */}
      <select className="filter-mode" hidden={!query} aria-label={t('search.mode')} title={t('search.mode')} value={mode} onChange={(e) => onMode(e.target.value as FilterMode)}>
        <option value="off">{t('search.mode.off')}</option>
        <option value="dim">{t('search.mode.dim')}</option>
        <option value="hide">{t('search.mode.hide')}</option>
      </select>
      {open && !query && (
        <div className="search-help" role="note">
          <strong>{t('search.helpTitle')}</strong>
          {(['words', 'tag', 'person', 'any', 'owner', 'task', 'due', 'combine'] as const).map((k) => (
            <button key={k} tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={() => onQuery(t(`search.example.${k}`).split(' — ')[0])}>
              {t(`search.example.${k}`)}
            </button>
          ))}
        </div>
      )}
      {open && query && hits.length > 0 && (
        <ul className="search-results" role="listbox">
          {hits.slice(0, 30).map((h, i) => (
            <li key={`${h.sheet}${h.node}`} role="option" aria-selected={i === index}>
              <button
                tabIndex={-1}
                className={i === index ? 'on' : ''}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  go(i)
                  setOpen(false)
                }}
              >
                {textOf(h) || t('app.untitled')}
                {doc.sheets.length > 1 && <span className="muted"> · {sheetOf(h)}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
})
