// The form for a task that is a checkbox line in a note: what it says is
// edited here and written back into that line.

import { useId, useRef, useState } from 'react'
import type { NoteTask } from '../generated/NoteTask'
import type { NoteTaskFields } from '../generated/NoteTaskFields'
import type { TaskStatus } from '../generated/TaskStatus'
import { t } from '../i18n'
import { useDialogFocus } from '../useDialogFocus'
import { noteWithStatus } from './calendar'

interface Props {
  /** Names of the document's people directory, offered for the responsible people. */
  directory: string[]
  task: NoteTask
  /** Values used elsewhere, offered while typing. */
  options: { people: string[]; tags: string[]; projects: string[]; subjects: string[] }
  today: string
  onSave: (fields: NoteTaskFields) => void
  onOpenNote: () => void
  onClose: () => void
}

const STATUSES: TaskStatus[] = ['open', 'in_progress', 'blocked', 'done', 'cancelled']

/** Names from a field: separated by commas, without the signs of the line. */
const namesOf = (text: string, sign: string) => [
  ...new Set(
    text
      .split(',')
      .map((x) => x.trim().replace(new RegExp(`^\\${sign}`), '').trim())
      .filter(Boolean),
  ),
]

export function NoteTaskEditor({ task, options, directory, today, onSave, onOpenNote, onClose }: Props) {
  const [f, setF] = useState<NoteTaskFields>(task.fields)
  const [people, setPeople] = useState(task.fields.people.join(', '))
  const [tags, setTags] = useState(task.fields.tags.join(', '))
  const ref = useRef<HTMLDivElement>(null)
  useDialogFocus(ref)
  const id = useId()
  const set = (patch: Partial<NoteTaskFields>) => setF((old) => ({ ...old, ...patch }))
  const text = f.text.trim()
  // People of the directory first, then names only used in notes.
  const offered = [...new Set([...directory, ...options.people])]
  const chosen = new Set(namesOf(people, '@').map((n) => n.toLowerCase()))
  const save = () => {
    if (!text) return
    onSave({ ...f, text, people: namesOf(people, '@'), tags: namesOf(tags, '#').map((x) => x.replace(/\s+/g, '-')), project: f.project.trim(), subject: f.subject.trim() })
  }
  const list = (name: string, values: string[]) => (
    <datalist id={`${id}-${name}`}>
      {values.map((v) => (
        <option key={v} value={v} />
      ))}
    </datalist>
  )
  return (
    <div className="palette-backdrop" onPointerDown={onClose}>
      <div className="export-dialog note-task-dialog" ref={ref} role="dialog" aria-label={t('noteTask.title')} onPointerDown={(e) => e.stopPropagation()} onKeyDown={(e) => (e.key === 'Escape' ? onClose() : e.key === 'Enter' && (e.metaKey || e.ctrlKey) && save())}>
        <header>
          <h2>{t('noteTask.title')}</h2>
          <button className="mini" onClick={onClose} aria-label={t('export.cancel')}>
            ✕
          </button>
        </header>
        <form
          className="note-task-form"
          onSubmit={(e) => {
            e.preventDefault()
            save()
          }}
        >
          <label className="wide">
            <span>{t('noteTask.text')}</span>
            <input value={f.text} onChange={(e) => set({ text: e.target.value })} autoFocus />
          </label>
          <label>
            <span>{t('details.status')}</span>
            <select value={f.status} onChange={(e) => setF((old) => noteWithStatus(old, e.target.value as TaskStatus, today))}>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {t(`status.${s}`)}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>{t('details.priority')}</span>
            <select value={f.priority ?? ''} onChange={(e) => set({ priority: e.target.value ? Number(e.target.value) : null })}>
              <option value="">–</option>
              {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>{t('details.start')}</span>
            <input type="date" value={f.start ?? ''} max={f.due ?? undefined} onChange={(e) => set({ start: e.target.value || null })} />
          </label>
          <label>
            <span>{t('details.due')}</span>
            <input type="date" value={f.due ?? ''} min={f.start ?? undefined} onChange={(e) => set({ due: e.target.value || null })} />
          </label>
          <label>
            <span>{t('task.project')}</span>
            <input value={f.project} list={`${id}-projects`} onChange={(e) => set({ project: e.target.value })} />
            {list('projects', options.projects)}
          </label>
          <label>
            <span>{t('task.subject')}</span>
            <input value={f.subject} list={`${id}-subjects`} onChange={(e) => set({ subject: e.target.value })} />
            {list('subjects', options.subjects)}
          </label>
          <label>
            <span>{t('noteTask.people')}</span>
            <input value={people} placeholder={offered.slice(0, 2).join(', ')} onChange={(e) => setPeople(e.target.value)} />
          </label>
          {offered.some((name) => !chosen.has(name.toLowerCase())) && (
            <p className="note-task-people wide" role="group" aria-label={t('noteTask.addPerson')}>
              {offered
                .filter((name) => !chosen.has(name.toLowerCase()))
                .slice(0, 12)
                .map((name) => (
                  <button key={name} type="button" className="filter-chip person" onClick={() => setPeople([...namesOf(people, '@'), name].join(', '))}>
                    + {name}
                  </button>
                ))}
            </p>
          )}
          <label>
            <span>{t('noteTask.tags')}</span>
            <input value={tags} placeholder={options.tags.slice(0, 2).join(', ')} onChange={(e) => setTags(e.target.value)} />
          </label>
          <p className="muted small wide">
            {t('noteTask.where')} <strong>{task.note}</strong>, {t('noteTask.line')} {task.line + 1}
          </p>
        </form>
        <footer>
          <button onClick={onOpenNote}>{t('noteTask.openNote')}</button>
          <span className="spacer" />
          <button onClick={onClose}>{t('export.cancel')}</button>
          <button className="primary" disabled={!text} onClick={save}>
            {t('noteTask.save')}
          </button>
        </footer>
      </div>
    </div>
  )
}
