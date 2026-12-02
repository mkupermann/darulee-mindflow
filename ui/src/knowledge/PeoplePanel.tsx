import { useRef, useState } from 'react'
import { newId } from '../api'
import type { Person } from '../generated/Person'
import { t } from '../i18n'
import { initials, personColor, removePersonCommand, type KnowledgeCtx } from './context'
import { isEmail } from './address'

/** The document's person directory. */
interface Props {
  ctx: KnowledgeCtx
  onShowTasks: (name: string) => void
  onShowTopics: (name: string) => void
  /** People kept with the open project (undefined without a project). */
  projectPeople?: Person[]
  onSaveToProject?: (people: Person[]) => void
}

export function PeoplePanel({ ctx, onShowTasks, onShowTopics, projectPeople, onSaveToProject }: Props) {
  const { doc, exec } = ctx
  const [name, setName] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [badEmail, setBadEmail] = useState(false)
  const nameRef = useRef<HTMLInputElement>(null)
  const people = Object.values(doc.people).sort((a, b) => a.name.localeCompare(b.name))

  const count = (id: string) => {
    let n = 0
    for (const sh of doc.sheets) for (const node of Object.values(sh.nodes)) if (node.people.includes(id) || node.owners.includes(id) || node.task?.assignees.includes(id)) n++
    return n
  }

  // People of the project this map does not know yet (by id, or by the same name).
  const known = new Set(people.map((p) => p.name.trim().toLowerCase()))
  const missing = (projectPeople ?? []).filter((p) => !doc.people[p.id] && !known.has(p.name.trim().toLowerCase()))
  const unsaved = people.some((p) => JSON.stringify(projectPeople?.find((x) => x.id === p.id)) !== JSON.stringify(p))

  const update = (p: Person, patch: Partial<Person>) => exec({ type: 'update_person', person: { ...p, ...patch } })

  return (
    <div className="people">
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault()
          const n = name.trim()
          // Nothing typed yet: show where the name goes instead of doing nothing.
          if (!n) return nameRef.current?.focus()
          exec({ type: 'add_person', person: { id: newId(), name: n, email: '', role: '', color: '' } })
          setName('')
        }}
      >
        <input ref={nameRef} aria-label={t('people.new')} placeholder={t('people.new')} value={name} onChange={(e) => setName(e.target.value)} />
        <button className="mini" type="submit" aria-label={t('people.add')} title={t('people.add')}>
          +
        </button>
      </form>
      <ul className="people-list">
        {people.map((p) => (
          <li key={p.id}>
            <button className="person-row" onClick={() => (setBadEmail(false), setOpen(open === p.id ? null : p.id))} aria-expanded={open === p.id}>
              <i style={{ background: personColor(p.id, p.color) }}>{initials(p.name)}</i>
              <span>
                {p.name}
                {p.role && <small className="muted"> · {p.role}</small>}
              </span>
              <small className="muted">{count(p.id)}</small>
            </button>
            {open === p.id && (
              <div className="person-edit">
                {(['name', 'email', 'role'] as const).map((k) => (
                  <label key={k} className="field">
                    <span>{t(`people.${k}`)}</span>
                    <input
                      key={p[k]}
                      defaultValue={p[k]}
                      type={k === 'email' ? 'email' : 'text'}
                      aria-invalid={(k === 'email' && badEmail) || undefined}
                      onBlur={(e) => {
                        const v = e.target.value.trim()
                        if (k === 'email') {
                          setBadEmail(!!v && !isEmail(v))
                          if (v && !isEmail(v)) return
                        }
                        if (v !== p[k] && (k !== 'name' || v)) update(p, { [k]: v })
                      }}
                    />
                    {k === 'email' && badEmail && (
                      <small className="field-error" role="alert">
                        {t('people.emailInvalid')}
                      </small>
                    )}
                  </label>
                ))}
                <label className="field">
                  <span>{t('people.color')}</span>
                  <input type="color" value={personColor(p.id, p.color)} onChange={(e) => update(p, { color: e.target.value })} />
                </label>
                <div className="row">
                  <button className="mini" onClick={() => onShowTasks(p.name)}>
                    {t('people.showTasks')}
                  </button>
                  <button className="mini" onClick={() => onShowTopics(p.name)} title={t('people.showTopicsHint')}>
                    {t('people.showTopics')}
                  </button>
                  <button className="mini danger" onClick={() => exec(removePersonCommand(doc, p.id))}>
                    {t('people.remove')}
                  </button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
      {!people.length && <p className="panel-empty">{t('people.none')}</p>}
      {projectPeople && (
        <div className="people-project">
          <p className="muted small">{t('people.projectHint')}</p>
          <div className="row">
            <button className="mini" disabled={!missing.length} onClick={() => exec({ type: 'batch', commands: missing.map((person) => ({ type: 'add_person', person })) })}>
              {t('people.fromProject')} ({missing.length})
            </button>
            <button className="mini" disabled={!people.length || !unsaved} onClick={() => onSaveToProject?.([...projectPeople.filter((p) => !doc.people[p.id]), ...people])}>
              {t('people.toProject')}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
