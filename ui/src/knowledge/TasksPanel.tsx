import { Fragment, useMemo, useState } from 'react'
import type { Node } from '../generated/Node'
import type { NoteTask } from '../generated/NoteTask'
import type { NoteTaskFields } from '../generated/NoteTaskFields'
import { collectTasks, newSubtask, noteItems, noteWithStatus, optionsOf, personName } from '../calendar/calendar'
import { newId } from '../api'
import { loadKeys, nest, saveKeys, shownRows, toggled } from './subtasks'
import { GROUPINGS, groupTasks, pathText, type Grouping, type Words } from '../calendar/places'
import { NoteTaskEditor } from '../calendar/NoteTaskEditor'
import { toggleChip } from '../board/filter'
import { t } from '../i18n'
import { initials, nodeIn, personColor, type KnowledgeCtx } from './context'
import { matchesNoteTask, normalize, parseQuery, search, today } from './query'
import { isClosed, setStatus, subtasks, taskAbove } from './tasks'

export type TaskScope = 'document' | 'sheet' | 'branch'

interface Props {
  ctx: KnowledgeCtx
  query: string
  onQuery: (q: string) => void
  scope: TaskScope
  onScope: (s: TaskScope) => void
  /** Root of the branch scope (the focused topic). */
  branch: string | null
  /** The checkbox lines of the notes folder; they show with the whole document. */
  noteTasks: NoteTask[]
  /** Writes a task back into its note. */
  onNoteTask: (task: NoteTask, fields: NoteTaskFields) => void
  onOpenNote: (note: string) => void
  /** Adds a subtask below a task in a note. */
  onNoteSubtask: (task: NoteTask, text: string) => void
}

const RANK: Record<string, number> = { blocked: 0, in_progress: 1, open: 2, done: 3, cancelled: 4 }

/** All tasks of the document, sheet or branch, filtered with the query language. */
export function TasksPanel({ ctx, query, onQuery, scope, onScope, branch, noteTasks, onNoteTask, onOpenNote, onNoteSubtask }: Props) {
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
  // Tasks written in notes belong to no sheet: they show with the whole document.
  const fromNotes = useMemo(() => {
    if (scope !== 'document') return []
    const q = parseQuery(query)
    return noteTasks
      .filter((n) => matchesNoteTask(n.fields, q, now))
      .sort((a, b) => RANK[a.fields.status] - RANK[b.fields.status] || (a.fields.due ?? '9999').localeCompare(b.fields.due ?? '9999') || (a.fields.priority ?? 10) - (b.fields.priority ?? 10))
  }, [noteTasks, query, scope, now])
  const [editing, setEditing] = useState<NoteTask | null>(null)
  // Subtasks stand under their task; a task folds away what is below it.
  const [folded, setFoldedState] = useState(() => loadKeys('tasks.folded'))
  const fold = (key: string) => {
    const next = toggled(folded, key)
    saveKeys('tasks.folded', next)
    setFoldedState(next)
  }
  /** The task a new subtask is being typed for. */
  const [subFor, setSubFor] = useState<string | null>(null)
  const mapTree = useMemo(() => {
    const kept = rows.filter((r) => !(hideClosed && isClosed(r.node.task.status)))
    return nest(kept.map((r) => ({ ...r, key: `${r.sheet.id}/${r.node.id}`, parent: taskAbove(r.sheet, r.node.id) })))
  }, [rows, hideClosed])
  const noteTree = useMemo(() => {
    const kept = fromNotes.filter((n) => !(hideClosed && isClosed(n.fields.status)))
    return nest(kept.map((n) => ({ task: n, key: `note:${n.note}#${n.line}`, parent: n.parent == null ? null : `note:${n.note}#${n.parent}` })))
  }, [fromNotes, hideClosed])
  /** The handle that folds a task's subtasks, or the room it would take, so the rows line up. */
  const handle = (key: string, kids: number, title: string, inTree: boolean) =>
    kids > 0 ? (
      <button className="task-fold" aria-expanded={!folded.has(key)} aria-label={`${folded.has(key) ? t('subtasks.show') : t('subtasks.hide')}: ${title}`} title={folded.has(key) ? t('subtasks.show') : t('subtasks.hide')} onClick={() => fold(key)}>
        {folded.has(key) ? '▸' : '▾'}
      </button>
    ) : inTree ? (
      <span className="task-fold" aria-hidden />
    ) : null
  const subInput = (depth: number, add: (text: string) => void) => (
    <li className="task-row task-sub-new" style={{ paddingLeft: 14 + (depth + 1) * 18 }}>
      <input
        autoFocus
        aria-label={t('subtasks.new')}
        placeholder={t('subtasks.new')}
        onKeyDown={(e) => {
          if (e.key === 'Escape') e.currentTarget.value = ''
          if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur()
        }}
        onBlur={(e) => {
          const text = e.target.value
          setSubFor(null)
          if (text.trim()) add(text)
        }}
      />
    </li>
  )
  const addButton = (key: string, title: string) => (
    <button
      className="task-sub-add"
      aria-label={`${t('subtasks.add')}: ${title}`}
      title={t('subtasks.add')}
      onClick={() => {
        if (folded.has(key)) fold(key)
        setSubFor(key)
      }}
    >
      +
    </button>
  )
  const directory = useMemo(() => Object.values(doc.people), [doc])
  const cal = useMemo(() => new Map([...collectTasks(doc), ...noteItems(noteTasks, Object.values(doc.people))].map((x) => [x.key, x])), [doc, noteTasks])
  const words: Words = useMemo(() => ({ note: t('noteTask.note'), subtaskOf: t('places.subtaskOf'), noProject: t('places.noProject'), noPerson: t('places.noPerson'), status: (st) => t(`status.${st}`) }), [])
  const [group, setGroupState] = useState<Grouping>(() => {
    try {
      const g = localStorage.getItem('tasks.group') as Grouping
      return GROUPINGS.includes(g) ? g : 'none'
    } catch {
      return 'none'
    }
  })
  const setGroup = (g: Grouping) => {
    setGroupState(g)
    try {
      localStorage.setItem('tasks.group', g)
    } catch {
      // Without storage the choice lasts for this session.
    }
  }
  /** Where a task lies, as a line below it; a subtask stands below its task and needs none. */
  const pathLine = (rowKey: string, depth: number) => {
    const task = cal.get(rowKey)
    return task && (depth === 0 || group !== 'none') ? <span className="task-path">{pathText(task, words)}</span> : null
  }
  // What the pickers and the form offer: everything used on a task anywhere.
  const options = useMemo(() => optionsOf([...collectTasks(doc), ...noteItems(noteTasks, Object.values(doc.people))]), [doc, noteTasks])
  const open = rows.filter((r) => r.node.task.status !== 'done' && r.node.task.status !== 'cancelled').length + fromNotes.filter((n) => !isClosed(n.fields.status)).length

  // The pickers write the same words one could type, so both ways stay in step.
  const people = Object.values(doc.people).sort((a, b) => a.name.localeCompare(b.name))
  const tokens = query.split(/\s+/).filter(Boolean)
  const personToken = tokens.find((x) => x.startsWith('@') && x.length > 1)
  const dueToken = tokens.find((x) => /^(fällig|due):/i.test(x))
  const replaceToken = (old: string | undefined, next: string) => onQuery([...tokens.filter((x) => x !== old), next].filter(Boolean).join(' '))
  const firstName = (name: string) => name.split(/\s+/)[0].toLowerCase()
  const chosen = parseQuery(query)
  /** One project or subject at a time from the picker: the old term goes, the new one comes. */
  const pickField = (kind: 'project' | 'subject', current: string[], value: string) => {
    let next = query
    for (const old of current) next = toggleChip(next, kind, old, t(`tasks.${kind}Word`))
    onQuery(value ? toggleChip(next, kind, value, t(`tasks.${kind}Word`)) : next)
  }
  const fieldPicker = (kind: 'project' | 'subject', values: string[], current: string[]) =>
    values.length > 0 && (
      <select aria-label={t(`task.${kind}`)} value={values.find((v) => current.includes(normalize(v).trim())) ?? ''} onChange={(e) => pickField(kind, current, e.target.value)}>
        <option value="">{t(`task.${kind}.any`)}</option>
        {values.map((v) => (
          <option key={v} value={v}>
            {v}
          </option>
        ))}
      </select>
    )

  const mapRow = ({ row: { sheet: sh, node, key: rowKey }, depth, kids }: (typeof mapTree)[number], inTree: boolean) => {
          const task = node.task
          const done = task.status === 'done'
          const overdue = !!task.due && task.due < now && !done && task.status !== 'cancelled'
          const subs = subtasks(sh, node.id)
          return (
            <Fragment key={rowKey}>
            <li className={`task-row ${task.status} ${depth ? 'sub' : ''}`} data-depth={depth} style={depth ? { paddingLeft: 14 + depth * 18 } : undefined}>
              {handle(rowKey, kids, node.text, inTree)}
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
                </span>
                {pathLine(rowKey, depth)}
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
              {addButton(rowKey, node.text)}
            </li>
            {subFor === rowKey && subInput(depth, (text) => ctx.update((d) => newSubtask(d, sh.id, node.id, text, newId())))}
            </Fragment>
          )
  }
  const noteRow = ({ row: { task: n, key: rowKey }, depth, kids }: (typeof noteTree)[number], inTree: boolean) => {
              const f = n.fields
              const done = f.status === 'done'
              const overdue = !!f.due && f.due < now && !isClosed(f.status)
              return (
                <Fragment key={rowKey}>
                <li className={`task-row ${f.status} ${depth ? 'sub' : ''}`} data-depth={depth} style={depth ? { paddingLeft: 14 + depth * 18 } : undefined}>
                  {handle(rowKey, kids, f.text, inTree)}
                  <input type="checkbox" aria-label={`${t('tasks.done')}: ${f.text}`} checked={done} onChange={() => onNoteTask(n, noteWithStatus(f, done ? 'open' : 'done', now))} />
                  <button className="task-text" title={t('noteTask.edit')} onClick={() => setEditing(n)}>
                    {f.priority != null && <b className={`prio p${Math.min(f.priority, 5)}`}>{f.priority}</b>}
                    {f.text}
                    <span className="task-meta">
                      {f.status !== 'open' && f.status !== 'done' && <em>{t(`status.${f.status}`)}</em>}
                      {done && f.completed ? (
                        <time title={t('details.completedOn')}>✓ {new Date(f.completed + 'T00:00').toLocaleDateString()}</time>
                      ) : (
                        f.due && <time className={overdue ? 'overdue' : undefined}>{new Date(f.due + 'T00:00').toLocaleDateString()}</time>
                      )}
                      {f.project && <span>{f.project}</span>}
                    </span>
                    {pathLine(rowKey, depth)}
                  </button>
                  <span className="avatars">
                    {[...new Set(f.people.map((name) => personName(name, directory)))].map((name) => {
                      const known = directory.find((p) => p.name === name)
                      return (
                        <i key={name} title={name} style={{ background: personColor(known?.id ?? name, known?.color ?? '') }}>
                          {initials(name)}
                        </i>
                      )
                    })}
                  </span>
                  {addButton(rowKey, f.text)}
                </li>
                {subFor === rowKey && subInput(depth, (text) => onNoteSubtask(n, text))}
                </Fragment>
              )
  }
  // In groups: the tasks of the map and of the notes together, each group a tree of its own.
  const grouped =
    group === 'none'
      ? []
      : groupTasks(
          [...mapTree.map((r) => r.row.key), ...noteTree.map((r) => r.row.key)].flatMap((k) => cal.get(k) ?? []),
          group,
          words,
        ).map((g) => {
          const keys = new Set(g.tasks.map((x) => x.key))
          return { key: g.key, label: g.label, count: g.tasks.length, tree: nest<{ key: string; parent: string | null }>([...mapTree, ...noteTree].map((r) => r.row).filter((r) => keys.has(r.key))) }
        })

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
        {(options.projects.length > 0 || options.subjects.length > 0) && (
          <div className="tasks-pick">
            {fieldPicker('project', options.projects, chosen.projects)}
            {fieldPicker('subject', options.subjects, chosen.subjects)}
          </div>
        )}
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
            {open} {t('tasks.open')} · {rows.length + fromNotes.length - open} {t('tasks.closed')}
          </span>
          <label className="export-check">
            <input type="checkbox" checked={hideClosed} onChange={(e) => setHideClosed(e.target.checked)} />
            {t('tasks.hideClosed')}
          </label>
        </p>
        <div className="muted small tasks-group-row">
          <label className="tasks-grouping">
            {t('places.groupBy')}
            <select aria-label={t('places.groupBy')} value={group} onChange={(e) => setGroup(e.target.value as Grouping)}>
              {GROUPINGS.map((g) => (
                <option key={g} value={g}>
                  {t(`places.group.${g}`)}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
      {group === 'none' ? (
        <>
          <ul className="task-list">{shownRows(mapTree, folded).map((item) => mapRow(item, mapTree.some((r) => r.kids > 0)))}</ul>
          {noteTree.length > 0 && (
            <>
              <h3 className="tasks-section">{t('noteTask.section')}</h3>
              <ul className="task-list from-notes">{shownRows(noteTree, folded).map((item) => noteRow(item, noteTree.some((r) => r.kids > 0)))}</ul>
            </>
          )}
        </>
      ) : (
        grouped.map((g) => (
          <section key={g.key} className="task-group" aria-label={g.label}>
            <h3 className="tasks-section">
              {g.label} <span className="muted">{g.count}</span>
            </h3>
            <ul className="task-list">{shownRows(g.tree, folded).map((item) => ('task' in item.row ? noteRow(item as never, g.tree.some((r) => r.kids > 0)) : mapRow(item as never, g.tree.some((r) => r.kids > 0))))}</ul>
          </section>
        ))
      )}
      {!rows.length && !fromNotes.length && <p className="panel-empty">{t('tasks.none')}</p>}
      {editing && (
        <NoteTaskEditor
          task={editing}
          options={options}
          directory={directory.map((p) => p.name)}
          today={now}
          onClose={() => setEditing(null)}
          onOpenNote={() => (setEditing(null), onOpenNote(editing.note))}
          onSave={(fields) => {
            setEditing(null)
            onNoteTask(editing, fields)
          }}
        />
      )}
    </div>
  )
}
