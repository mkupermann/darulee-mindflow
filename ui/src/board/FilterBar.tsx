// The filter bar above a task board: click a tag or a person to show only
// their cards. The chips write into the search (see `filter.ts`).

import type { MessageKey } from '../i18n'
import { normalize } from '../knowledge/query'
import type { ChipKind } from './filter'

interface Props {
  tags: string[]
  people: { id: string; name: string }[]
  active: { tags: string[]; people: string[] }
  onToggle: (kind: ChipKind, value: string) => void
  /** Cards that do not fit are hidden instead of dimmed. */
  hide: boolean
  onHide: (hide: boolean) => void
  onClear: () => void
  /** Space taken on the left by an open palette; closed, its button sits in the corner. */
  left: number
  t: (key: MessageKey) => string
}

export function FilterBar({ tags, people, active, onToggle, hide, onHide, onClear, left, t }: Props) {
  if (!tags.length && !people.length) return null
  const chip = (kind: ChipKind, value: string, label: string, on: boolean) => (
    <button key={`${kind}:${value}`} type="button" className={`filter-chip ${kind} ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => onToggle(kind, value)}>
      {label}
    </button>
  )
  const any = active.tags.length > 0 || active.people.length > 0
  return (
    <div className="filter-bar" role="toolbar" aria-label={t('filter.label')} style={{ left: left ? left + 14 : 116 }}>
      {people.length > 0 && (
        <div className="filter-group" role="group" aria-label={t('filter.people')}>
          <span className="filter-title">{t('filter.people')}</span>
          {people.map((p) => chip('person', p.name, p.name, active.people.includes(normalize(p.name).trim())))}
        </div>
      )}
      {tags.length > 0 && (
        <div className="filter-group" role="group" aria-label={t('filter.tags')}>
          <span className="filter-title">{t('filter.tags')}</span>
          {tags.map((tag) => chip('tag', tag, `#${tag}`, active.tags.includes(normalize(tag).trim())))}
        </div>
      )}
      <label className="filter-hide" title={t('search.mode')}>
        <input type="checkbox" checked={hide} onChange={(e) => onHide(e.target.checked)} />
        {t('search.mode.hide')}
      </label>
      {any && (
        <button type="button" className="filter-clear" onClick={onClear}>
          {t('filter.clear')}
        </button>
      )}
    </div>
  )
}
