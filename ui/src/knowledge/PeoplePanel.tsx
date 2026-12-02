import { useState } from 'react'
import { newId } from '../api'
import type { Person } from '../generated/Person'
import { t } from '../i18n'
import { initials, personColor, removePersonCommand, type KnowledgeCtx } from './context'

/** The document's person directory. */
export function PeoplePanel({ ctx, onShowTasks }: { ctx: KnowledgeCtx; onShowTasks: (name: string) => void }) {
  const { doc, exec } = ctx
  const [name, setName] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const people = Object.values(doc.people).sort((a, b) => a.name.localeCompare(b.name))

  const count = (id: string) => {
    let n = 0
    for (const sh of doc.sheets) for (const node of Object.values(sh.nodes)) if (node.people.includes(id) || node.task?.assignees.includes(id)) n++
    return n
  }

  const update = (p: Person, patch: Partial<Person>) => exec({ type: 'update_person', person: { ...p, ...patch } })

  return (
    <div className="people">
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault()
          const n = name.trim()
          if (!n) return
          exec({ type: 'add_person', person: { id: newId(), name: n, email: '', role: '', color: '' } })
          setName('')
        }}
      >
        <input aria-label={t('people.new')} placeholder={t('people.new')} value={name} onChange={(e) => setName(e.target.value)} />
        <button className="mini" type="submit">
          +
        </button>
      </form>
      <ul className="people-list">
        {people.map((p) => (
          <li key={p.id}>
            <button className="person-row" onClick={() => setOpen(open === p.id ? null : p.id)} aria-expanded={open === p.id}>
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
                      onBlur={(e) => e.target.value.trim() !== p[k] && (k !== 'name' || e.target.value.trim()) && update(p, { [k]: e.target.value.trim() })}
                    />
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
    </div>
  )
}
