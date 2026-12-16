// The filter bar above a task board: one pick list per kind of filter
// (people, tags, each kind of tag written "Kind: value", project, subject).
// A list stays open while values are ticked. The picks write into the search
// (see `filter.ts`).

import { useEffect, useRef, useState } from 'react'
import type { MessageKey } from '../i18n'
import { normalize } from '../knowledge/query'
import { tagGroups, type ChipKind } from './filter'

interface Props {
  tags: string[]
  people: { id: string; name: string }[]
  projects: string[]
  subjects: string[]
  active: { tags: string[]; people: string[]; projects: string[]; subjects: string[] }
  onToggle: (kind: ChipKind, value: string) => void
  /** Cards that do not fit are hidden instead of dimmed. */
  hide: boolean
  onHide: (hide: boolean) => void
  onClear: () => void
  /** Space taken on the left by an open palette; closed, its button sits in the corner. */
  left: number
  t: (key: MessageKey) => string
}

interface Option {
  value: string
  label: string
  on: boolean
}

interface List {
  id: string
  title: string
  kind: ChipKind
  options: Option[]
}

/** From this many values on a list gets a field to narrow it down. */
const SEARCH_FROM = 9

export function FilterBar({ tags, people, projects, subjects, active, onToggle, hide, onHide, onClear, left, t }: Props) {
  const [open, setOpen] = useState<string | null>(null)
  const [find, setFind] = useState('')
  const bar = useRef<HTMLDivElement>(null)
  // Closed by a press outside, not by losing focus: WebKit gives a clicked button no focus.
  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => {
      if (!bar.current?.contains(e.target as Node)) setOpen(null)
    }
    window.addEventListener('pointerdown', outside, true)
    return () => window.removeEventListener('pointerdown', outside, true)
  }, [open])

  if (!tags.length && !people.length && !projects.length && !subjects.length) return null
  const chosen = (list: string[], value: string) => list.includes(normalize(value).trim())
  const lists: List[] = [
    { id: 'people', title: t('filter.people'), kind: 'person' as const, options: people.map((p) => ({ value: p.name, label: p.name, on: chosen(active.people, p.name) })) },
    ...tagGroups(tags).map((g) => ({
      id: `tags:${g.kind ?? ''}`,
      title: g.kind ?? t('filter.tags'),
      kind: 'tag' as const,
      options: g.tags.map(({ tag, label }) => ({ value: tag, label: g.kind === null ? `#${label}` : label, on: chosen(active.tags, tag) })),
    })),
    { id: 'project', title: t('task.project'), kind: 'project' as const, options: projects.map((name) => ({ value: name, label: name, on: chosen(active.projects, name) })) },
    { id: 'subject', title: t('task.subject'), kind: 'subject' as const, options: subjects.map((name) => ({ value: name, label: name, on: chosen(active.subjects, name) })) },
  ].filter((list) => list.options.length > 0)
  const any = active.tags.length + active.people.length + active.projects.length + active.subjects.length > 0
  const toggleList = (id: string) => {
    setFind('')
    setOpen((now) => (now === id ? null : id))
  }
  return (
    <div
      ref={bar}
      className="filter-bar"
      role="toolbar"
      aria-label={t('filter.label')}
      style={{ left: left ? left + 14 : 116 }}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !open) return
        e.stopPropagation()
        setOpen(null)
      }}
    >
      {lists.map((list) => {
        const on = list.options.filter((o) => o.on)
        const shown = list.options.filter((o) => !find.trim() || normalize(o.label).includes(normalize(find).trim()))
        return (
          <div key={list.id} className="filter-group">
            <button
              type="button"
              className={`filter-chip filter-pick ${list.kind} ${on.length ? 'on' : ''}`}
              aria-haspopup="listbox"
              aria-expanded={open === list.id}
              data-list={list.title}
              onClick={() => toggleList(list.id)}
            >
              <span className="filter-pick-title">{list.title}</span>
              {on.length > 0 && (
                <span className="filter-pick-value">
                  {on[0].label}
                  {on.length > 1 ? ` +${on.length - 1}` : ''}
                </span>
              )}
              <span className="filter-pick-arrow" aria-hidden="true">
                ▾
              </span>
            </button>
            {open === list.id && (
              <div className="filter-list" role="listbox" aria-multiselectable="true" aria-label={list.title}>
                {list.options.length >= SEARCH_FROM && (
                  <input className="filter-find" type="search" autoFocus value={find} placeholder={t('filter.find')} aria-label={t('filter.find')} onChange={(e) => setFind(e.target.value)} />
                )}
                {shown.map((o) => (
                  <button key={o.value} type="button" role="option" aria-selected={o.on} className={`filter-option ${list.kind} ${o.on ? 'on' : ''}`} onClick={() => onToggle(list.kind, o.value)}>
                    <span className="filter-check" aria-hidden="true">
                      {o.on ? '✓' : ''}
                    </span>
                    {o.label}
                  </button>
                ))}
                {shown.length === 0 && <div className="filter-none">{t('filter.none')}</div>}
              </div>
            )}
          </div>
        )
      })}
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
