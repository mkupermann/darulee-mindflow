// The list a new task's place is chosen from: the inbox, a suggestion, the
// places used last, the columns and main topics of the maps, the notes, and,
// once something is looked for, the tasks it could go below.

import { useMemo, useState } from 'react'
import type { Document } from '../generated/Document'
import { t } from '../i18n'
import type { CalTask } from './calendar'
import { placeKey, placeLabel, placeOptions, type Place, type Words } from './places'

interface Props {
  doc: Document
  tasks: CalTask[]
  /** The notes of the folder; null without one. */
  notes: string[] | null
  words: Words
  current: Place | null
  inbox: Place | null
  /** Offered first after the inbox, e.g. below the task that is selected. */
  suggested: Place | null
  recent: Place[]
  onPick: (place: Place) => void
  onClose: () => void
  /** Where on the screen the list opens. */
  x: number
  y: number
}

export function PlacePicker({ doc, tasks, notes, words, current, inbox, suggested, recent, onPick, onClose, x, y }: Props) {
  const [query, setQuery] = useState('')
  const sections = useMemo(() => {
    const wanted = query.trim().toLowerCase()
    const named = (places: (Place | null)[]) =>
      places
        .filter((p): p is Place => !!p)
        .map((place) => ({ place, label: placeLabel(doc, tasks, place, words) }))
        .filter((o) => o.label !== '?' && !o.label.endsWith(' ?') && o.label.toLowerCase().includes(wanted))
    const offered = placeOptions(doc, tasks, notes, query, words)
    const seen = new Set<string>()
    const fresh = <T extends { place: Place }>(list: T[]) => list.filter((o) => !seen.has(placeKey(o.place)) && (seen.add(placeKey(o.place)), true))
    return [
      { title: t('places.inbox'), items: fresh(named([inbox])) },
      { title: t('places.suggested'), items: fresh(named([suggested])) },
      { title: t('places.recent'), items: fresh(named(recent)) },
      { title: t('places.sheets'), items: fresh(offered.filter((o) => o.group === 'sheet')) },
      { title: t('places.notes'), items: fresh(offered.filter((o) => o.group === 'note')) },
      { title: t('places.tasks'), items: fresh(offered.filter((o) => o.group === 'task')) },
    ].filter((s) => s.items.length > 0)
  }, [doc, tasks, notes, words, inbox, suggested, recent, query])
  const first = sections[0]?.items[0]
  const left = Math.max(8, Math.min(x, window.innerWidth - 308))
  const top = Math.max(8, Math.min(y, window.innerHeight - 340))

  return (
    <div className="place-picker" role="dialog" aria-label={t('places.choose')} style={{ left, top }} onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), onClose())}>
      <input
        autoFocus
        aria-label={t('places.search')}
        placeholder={t('places.search')}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && first) onPick(first.place)
          if (e.key === 'ArrowDown') (e.currentTarget.parentElement?.querySelector('.place-option') as HTMLElement | null)?.focus()
        }}
      />
      <div className="place-list">
        {sections.map((s) => (
          <div key={s.title} role="group" aria-label={s.title}>
            <h4>{s.title}</h4>
            {s.items.map((o) => (
              <button
                key={placeKey(o.place)}
                type="button"
                className={`place-option ${current && placeKey(current) === placeKey(o.place) ? 'on' : ''}`}
                aria-pressed={!!current && placeKey(current) === placeKey(o.place)}
                onClick={() => onPick(o.place)}
                onKeyDown={(e) => {
                  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
                  e.preventDefault()
                  const all = [...(e.currentTarget.closest('.place-list')?.querySelectorAll<HTMLElement>('.place-option') ?? [])]
                  all[all.indexOf(e.currentTarget) + (e.key === 'ArrowDown' ? 1 : -1)]?.focus()
                }}
              >
                {o.label}
              </button>
            ))}
          </div>
        ))}
        {sections.length === 0 && <p className="muted small">{t('places.none')}</p>}
      </div>
      <p className="muted small place-hint">{t('places.hint')}</p>
    </div>
  )
}
