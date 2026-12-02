import { useMemo, useState } from 'react'
import type { Node } from '../generated/Node'
import { t } from '../i18n'
import { initials, nodeIn, personColor, type KnowledgeCtx } from './context'
import { parseQuery, search, today } from './query'
import { isClosed, setStatus, subtasks } from './tasks'

export type TaskScope = 'document' | 'sheet' | 'branch'

interface Props {
  ctx: KnowledgeCtx
  query: string
  onQuery: (q: string) => void
  scope: TaskScope
  onScope: (s: TaskScope) => void
  /** Root of the branch scope (the focused topic). */
  branch: string | null
}

const RANK: Record<string, number> = { blocked: 0, in_progress: 1, open: 2, done: 3, cancelled: 4 }

/** All tasks of the document, sheet or branch, filtered with the query language. */
export function TasksPanel({ ctx, query, onQuery, scope, onScope, branch }: Props) {
  const { doc, sheet } = ctx
  const now = today()

  const rows = useMemo(() => {
    const inBranch = new Set<string>()
    if (scope === 'branch' && branch) {
      const stack = [branch]
      while (stack.length) {
        const id = stack.pop()!
        inBranch.add(id)
        stack.push(...(sheet.nodes[id]?.children ?? []))
      }
    }
    const hits = search(doc, parseQuery(`${query} ist:aufgabe`), now).filter((h) => {
      if (scope === 'document') return true
      if (h.sheet !== sheet.id) return false
      return scope === 'sheet' || inBranch.has(h.node)
    })
    const rowsOut = hits.map((h) => {
      const sh = doc.sheets.find((x) => x.id === h.sheet)!
      return { sheet: sh, node: sh.nodes[h.node] as Node & { task: NonNullable<Node['task']> } }
    })
    return rowsOut.sort((a, b) => {
      const ta = a.node.task
      const tb = b.node.task
      return (
        RANK[ta.status] - RANK[tb.status] ||
        (ta.due ?? '9999').localeCompare(tb.due ?? '9999') ||
        (ta.priority ?? 10) - (tb.priority ?? 10)
      )
    })
  }, [doc, sheet, query, scope, branch, now])

  // Closed tasks stay in the count but can be taken out of the list.
  const [hideClosed, setHideClosedState] = useState(() => localStorage.getItem('tasks.hideClosed') === 'on')
  const setHideClosed = (v: boolean) => {
    localStorage.setItem('tasks.hideClosed', v ? 'on' : 'off')
    setHideClosedState(v)
  }
  const open = rows.filter((r) => r.node.task.status !== 'done' && r.node.task.status !== 'cancelled').length

  // The pickers write the same words one could type, so both ways stay in step.
  const people = Object.values(doc.people).sort((a, b) => a.name.localeCompare(b.name))
  const tokens = query.split(/\s+/).filter(Boolean)
  const personToken = tokens.find((x) => x.startsWith('@') && x.length > 1)
  const dueToken = tokens.find((x) => /^(fällig|due):/i.test(x))
  const replaceToken = (old: string | undefined, next: string) => onQuery([...tokens.filter((x) => x !== old), next].filter(Boolean).join(' '))
  const firstName = (name: string) => name.split(/\s+/)[0].toLowerCase()

  return (
    <div className="tasks">
      <div className="tasks-head">
        <input
          className="full"
          type="search"
          aria-label={t('tasks.filter')}
          placeholder={t('tasks.filterPlaceholder')}
          value={query}
          onChange={(e) => onQuery(e.target.value)}
        />
        <div className="tasks-pick">
          <select aria-label={t('tasks.person')} value={people.find((p) => `@${firstName(p.name)}` === personToken?.toLowerCase())?.id ?? ''} onChange={(e) => {
            const p = doc.people[e.target.value]
            replaceToken(personToken, p ? `@${firstName(p.name)}` : '')
          }}>
            <option value="">{t('tasks.anyPerson')}</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <select aria-label={t('tasks.due')} value={dueToken?.split(':')[1]?.toLowerCase() ?? ''} onChange={(e) => replaceToken(dueToken, e.target.value ? `${t('tasks.dueWord')}:${e.target.value}` : '')}>
            <option value="">{t('tasks.anyDue')}</option>
            {(['overdue', 'today', 'week'] as const).map((d) => (
              <option key={d} value={t(`tasks.dueValue.${d}`)}>
                {t(`tasks.due.${d}`)}
              </option>
            ))}
          </select>
        </div>
        <p className="muted small tasks-syntax">{t('tasks.syntax')}</p>
        <div className="segmented" role="radiogroup" aria-label={t('tasks.scope')}>
          {(['document', 'sheet', 'branch'] as const).map((s) => (
            <button key={s} role="radio" aria-checked={scope === s} className={scope === s ? 'on' : ''} onClick={() => onScope(s)} disabled={s === 'branch' && !branch}>
              {t(`tasks.scope.${s}`)}
            </button>
          ))}
        </div>
        <p className="muted small tasks-count">
          <span>
            {open} {t('tasks.open')} · {rows.length - open} {t('tasks.closed')}
          </span>
          <label className="export-check">
            <input type="checkbox" checked={hideClosed} onChange={(e) => setHideClosed(e.target.checked)} />
            {t('tasks.hideClosed')}
          </label>
        </p>
      </div>
      <ul className="task-list">
        {rows.map(({ sheet: sh, node }) => {
          const task = node.task
          const done = task.status === 'done'
          const overdue = !!task.due && task.due < now && !done && task.status !== 'cancelled'
          const subs = subtasks(sh, node.id)
          if (hideClosed && isClosed(task.status)) return null
          return (
            <li key={node.id} className={`task-row ${task.status}`}>
              <input
                type="checkbox"
                aria-label={`${t('tasks.done')}: ${node.text}`}
                checked={done}
                onChange={() =>
                  ctx.update((d) => {
                    const latest = d.sheets.find((x) => x.id === sh.id)
                    const cur = nodeIn(d, sh.id, node.id)?.task
                    return latest && cur ? setStatus(latest, node.id, cur.status === 'done' ? 'open' : 'done', now) : null
                  })
                }
              />
              <button className="task-text" onClick={() => ctx.goTo(sh.id, node.id)}>
                {task.priority != null && <b className={`prio p${Math.min(task.priority, 5)}`}>{task.priority}</b>}
                {node.text}
                <span className="task-meta">
                  {task.status !== 'open' && task.status !== 'done' && <em>{t(`status.${task.status}`)}</em>}
                  {subs && (
                    <span title={t('tasks.subtasks')}>
                      {subs.done}/{subs.total}
                    </span>
                  )}
                  {done && task.completed ? (
                    <time title={t('details.completedOn')}>✓ {new Date(task.completed + 'T00:00').toLocaleDateString()}</time>
                  ) : (
                    task.due && <time className={overdue ? 'overdue' : undefined}>{new Date(task.due + 'T00:00').toLocaleDateString()}</time>
                  )}
                  {scope === 'document' && doc.sheets.length > 1 && <span>{sh.name}</span>}
                </span>
              </button>
              <span className="avatars">
                {task.assignees.map((id) => {
                  const p = doc.people[id]
                  return p ? (
                    <i key={id} title={p.name} style={{ background: personColor(p.id, p.color) }}>
                      {initials(p.name)}
                    </i>
                  ) : null
                })}
              </span>
            </li>
          )
        })}
      </ul>
      {!rows.length && <p className="panel-empty">{t('tasks.none')}</p>}
    </div>
  )
}
