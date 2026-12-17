import { useEffect, useMemo, useRef, useState } from 'react'
import { linkAddress } from './address'
import { newTable } from './table'
import { makeTasks, setStatus, subtasks } from './tasks'
import { today } from './query'
import { TableEditor } from './TableEditor'
import { assetUrl } from '../api'
import { vault } from '../notes/vault'
import type { RecordKind } from '../media/record'
import type { Attachment } from '../generated/Attachment'
import { newId } from '../api'
import type { Command } from '../generated/Command'
import type { LinkTarget } from '../generated/LinkTarget'
import { noteUrl, parsePlace } from './places'
import type { Node } from '../generated/Node'
import type { Task } from '../generated/Task'
import type { Property } from '../generated/Property'
import type { TaskStatus } from '../generated/TaskStatus'
import { t } from '../i18n'
import { findNode, formatBytes, initials, nodeIn, personColor, type KnowledgeCtx, responsibleFor } from './context'
import { Markdown } from './Markdown'
import { HandPad } from '../draw/HandPad'
import { loadDraw } from '../draw/pens'
import type { Stroke } from '../generated/Stroke'
import { normalize } from './query'

const STATUSES: TaskStatus[] = ['open', 'in_progress', 'blocked', 'done', 'cancelled']

/** A request to show (and open) one section, e.g. after clicking a badge on the map. */
export interface DetailsFocus {
  section: string
  nonce: number
}

interface MediaProps {
  focus: DetailsFocus | null
  onAttach: (files: File[]) => void
  onSaveAsset: (attachment: Attachment) => void
  onRecord: (kind: RecordKind) => void
  /** A recording is running (only one at a time). */
  recording: boolean
}

/** Details of the focused topic, or of the selected frame. */
export function DetailsPanel({ ctx, nodeId, frameId, ...media }: { ctx: KnowledgeCtx; nodeId: string | null; frameId: string | null } & MediaProps) {
  if (frameId && ctx.sheet.frames[frameId]) return <FrameDetails ctx={ctx} frameId={frameId} />
  const node = nodeId ? ctx.sheet.nodes[nodeId] : undefined
  if (!node) return <p className="panel-empty">{t('details.empty')}</p>
  // Re-mount per node so local drafts never leak between topics.
  return <NodeDetails key={node.id} ctx={ctx} node={node} {...media} />
}

function FrameDetails({ ctx, frameId }: { ctx: KnowledgeCtx; frameId: string }) {
  const f = ctx.sheet.frames[frameId]
  return (
    <div className="details">
      <h2>{t('frame.title')}</h2>
      <section>
        <label className="field">
          <span>{t('frame.name')}</span>
          <input
            key={f.title}
            defaultValue={f.title}
            onBlur={(e) => e.target.value !== f.title && ctx.exec({ type: 'update_frame', sheet: ctx.sheet.id, frame: f.id, title: e.target.value, members: f.members })}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          />
        </label>
        <p className="muted">
          {f.members.filter((m) => ctx.sheet.nodes[m]).length} {t('frame.members')}
        </p>
        <button className="mini" onClick={() => ctx.exec({ type: 'remove_frame', sheet: ctx.sheet.id, frame: f.id })}>
          {t('frame.remove')}
        </button>
      </section>
    </div>
  )
}

function NodeDetails({ ctx, node, focus, onAttach, onSaveAsset, onRecord, recording }: { ctx: KnowledgeCtx; node: Node } & MediaProps) {
  const { doc, sheet, exec, update } = ctx
  const s = sheet.id
  /** Edits the node's newest state, so quick successive changes all survive. */
  const edit = (build: (n: Node) => Command | null) =>
    update((d) => {
      const n = nodeIn(d, s, node.id)
      return n ? build(n) : null
    })
  const [noteDraft, setNoteDraft] = useState<string | null>(null)
  const noteRef = useRef<HTMLTextAreaElement>(null)
  /** Wraps the selection (or marks the lines) with Markdown; the note is formatted when left. */
  const formatNote = (before: string, after = '', perLine = false) => {
    const el = noteRef.current
    if (!el || noteDraft === null) return
    const { selectionStart: a, selectionEnd: b, value } = el
    let next: string
    let from = a + before.length
    let to = b + before.length
    if (perLine) {
      const start = value.lastIndexOf('\n', a - 1) + 1
      const block = value.slice(start, b).split('\n').map((l) => (l.startsWith(before) ? l : before + l)).join('\n')
      next = value.slice(0, start) + block + value.slice(b)
      from = to = start + block.length
    } else {
      const inner = value.slice(a, b) || t('details.noteSample')
      next = value.slice(0, a) + before + inner + after + value.slice(b)
      to = from + inner.length
    }
    setNoteDraft(next)
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(from, to)
    })
  }
  const [tagInput, setTagInput] = useState('')
  const [propName, setPropName] = useState('')
  const [propValue, setPropValue] = useState('')
  const [url, setUrl] = useState('')
  const [urlInvalid, setUrlInvalid] = useState(false)
  const [dateInvalid, setDateInvalid] = useState(false)
  /** Dates are checked here, so the field can say what is wrong instead of jumping back. */
  const setDate = (key: 'start' | 'due', value: string) => {
    const other = key === 'start' ? node.task?.due : node.task?.start
    const [start, due] = key === 'start' ? [value, other] : [other, value]
    if (start && due && start > due) return setDateInvalid(true)
    setDateInvalid(false)
    patchTask({ [key]: value || null })
  }
  const [linkSearch, setLinkSearch] = useState('')
  const [lightbox, setLightbox] = useState<Attachment | null>(null)
  const [dragOver, setDragOver] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const filePicker = useRef<HTMLInputElement>(null)

  // Show the requested section; open the note editor or the file picker directly.
  useEffect(() => {
    if (!focus) return
    const section = focus.section === 'attach' ? 'attachments' : focus.section
    root.current?.querySelector(`[data-section="${section}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' })
    // Opening an editor is the purpose of the request, not derived state.
    // oxlint-disable-next-line react/set-state-in-effect
    if (focus.section === 'note') setNoteDraft((d) => d ?? node.note)
    if (focus.section === 'attach') filePicker.current?.click()
    // Only a new request (nonce) should act, not later edits of the node.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.nonce])

  const allTags = useMemo(() => {
    const set = new Set<string>()
    for (const sh of doc.sheets) for (const n of Object.values(sh.nodes)) n.tags.forEach((x) => set.add(x))
    return [...set].sort((a, b) => a.localeCompare(b))
  }, [doc])

  // Projects and subjects used anywhere in the document, offered while typing.
  const taskNames = useMemo(() => {
    const projects = new Set<string>()
    const subjects = new Set<string>()
    for (const sh of doc.sheets)
      for (const n of Object.values(sh.nodes)) {
        if (n.task?.project) projects.add(n.task.project)
        if (n.task?.subject) subjects.add(n.task.subject)
      }
    const sorted = (set: Set<string>) => [...set].sort((a, b) => a.localeCompare(b))
    return { projects: sorted(projects), subjects: sorted(subjects) }
  }, [doc])

  const people = Object.values(doc.people).sort((a, b) => a.name.localeCompare(b.name))
  const setTask = (task: Task | null) => exec({ type: 'set_task', sheet: s, node: node.id, task })
  const patchTask = (patch: Partial<Task> | ((t: Task) => Partial<Task>)) =>
    edit((n) => (n.task ? { type: 'set_task', sheet: s, node: n.id, task: { ...n.task, ...(typeof patch === 'function' ? patch(n.task) : patch) } } : null))
  const setProperties = (f: (properties: Property[]) => Property[]) => edit((n) => ({ type: 'set_properties', sheet: s, node: n.id, properties: f(n.properties) }))
  const setTags = (f: (tags: string[]) => string[]) => edit((n) => ({ type: 'set_tags', sheet: s, node: n.id, tags: f(n.tags) }))
  const setPeople = (f: (people: string[]) => string[]) => edit((n) => ({ type: 'set_node_people', sheet: s, node: n.id, people: f(n.people) }))
  const setOwners = (f: (owners: string[]) => string[]) => edit((n) => ({ type: 'set_node_owners', sheet: s, node: n.id, owners: f(n.owners) }))
  const inherited = responsibleFor(sheet, node.id)
  const subs = node.task ? subtasks(sheet, node.id) : null

  const addTag = (raw: string) => {
    const tag = raw.trim().replace(/^#/, '')
    setTagInput('')
    if (!tag) return
    setTags((tags) => (tags.includes(tag) ? tags : [...tags, tag]))
  }

  const addLink = (target: LinkTarget, title: string) =>
    edit((n) => ({ type: 'add_link', sheet: s, node: n.id, index: n.links.length, link: { id: newId(), target, title } }))

  const linkCandidates = useMemo(() => {
    const q = normalize(linkSearch.trim())
    if (!q) return []
    const out: { sheet: string; sheetName: string; node: string; text: string }[] = []
    for (const sh of doc.sheets)
      for (const n of Object.values(sh.nodes))
        if (n.id !== node.id && normalize(n.text).includes(q)) out.push({ sheet: sh.id, sheetName: sh.name, node: n.id, text: n.text })
    return out.slice(0, 8)
  }, [linkSearch, doc, node.id])
  const sheetCandidates = useMemo(() => {
    const q = normalize(linkSearch.trim())
    return q ? doc.sheets.filter((sh) => normalize(sh.name).includes(q)).slice(0, 4) : []
  }, [linkSearch, doc])
  const noteCandidates = useMemo(() => {
    const q = normalize(linkSearch.trim())
    return q && ctx.notes ? ctx.notes.filter((n) => normalize(n).includes(q)).slice(0, 5) : []
  }, [linkSearch, ctx.notes])
  /** Sections of the notes found, loaded when the search settles. */
  const [sections, setSections] = useState<{ note: string; heading: string }[]>([])
  useEffect(() => {
    const list = noteCandidates.slice(0, 3)
    if (!list.length || !ctx.noteHeadings) return
    let cancelled = false
    const timer = setTimeout(async () => {
      const found = await Promise.all(list.map(async (note) => ((await ctx.noteHeadings!(note).catch(() => [])) as string[]).map((heading) => ({ note, heading }))))
      if (!cancelled) setSections(found.flat().slice(0, 8))
    }, 200)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [noteCandidates, ctx])
  const shownSections = noteCandidates.length ? sections.filter((s) => noteCandidates.includes(s.note)) : []

  const personChip = (id: string, onRemove: () => void) => {
    const p = doc.people[id]
    if (!p) return null
    return (
      <span key={id} className="chip person">
        <i style={{ background: personColor(p.id, p.color) }}>{initials(p.name)}</i>
        {p.name}
        <button aria-label={`${t('details.remove')} ${p.name}`} onClick={onRemove}>
          ×
        </button>
      </span>
    )
  }

  const personPicker = (taken: string[], onPick: (id: string) => void, label: string) => {
    const free = people.filter((p) => !taken.includes(p.id))
    if (!free.length) return null
    return (
      <select aria-label={label} value="" onChange={(e) => e.target.value && onPick(e.target.value)}>
        <option value="">+ {label}</option>
        {free.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
    )
  }

  return (
    <div className="details" ref={root}>
      <h2 title={node.text}>{node.text || t('app.untitled')}</h2>

      {node.note_ref && (
        <section data-section="note-file">
          <header>
            <h3>{t('notes.file')}</h3>
            <button className="mini" onClick={() => exec({ type: 'set_note_ref', sheet: s, node: node.id, note_ref: null })} title={t('notes.unlinkHint')}>
              {t('notes.unlink')}
            </button>
          </header>
          <button className="note-file-link" onClick={() => ctx.openUrl(`note:${node.note_ref}`)}>
            📄 {node.note_ref}
          </button>
          <NoteFilePreview name={node.note_ref} onLink={ctx.openUrl} />
        </section>
      )}
      <section data-section="note">
        <header>
          <h3>{node.note_ref ? t('notes.extra') : t('details.note')}</h3>
          {!node.note_ref && ctx.linkNote && noteDraft === null && (
            <button className="mini" onClick={() => ctx.linkNote?.(node.id)} title={t('notes.linkTopicHint')}>
              {t('notes.asFile')}
            </button>
          )}
          {noteDraft === null && (
            <button className="mini" onClick={() => setNoteDraft(node.note)}>
              {node.note ? t('details.edit') : t('details.addNote')}
            </button>
          )}
        </header>
        {noteDraft === null ? (
          node.note ? (
            <div className="note-view" onDoubleClick={() => setNoteDraft(node.note)}>
              <Markdown source={node.note} onLink={ctx.openUrl} />
            </div>
          ) : null
        ) : (
          <>
            {/* The buttons must not take the focus: leaving the field saves the note. */}
            <div className="note-tools" role="toolbar" aria-label={t('details.noteFormat')} onMouseDown={(e) => e.preventDefault()}>
              <button className="mini" title={t('details.noteBold')} aria-label={t('details.noteBold')} onClick={() => formatNote('**', '**')}>
                <b>{t('details.noteBoldLetter')}</b>
              </button>
              <button className="mini" title={t('details.noteItalic')} aria-label={t('details.noteItalic')} onClick={() => formatNote('*', '*')}>
                <i>{t('details.noteItalicLetter')}</i>
              </button>
              <button className="mini" title={t('details.noteHeading')} aria-label={t('details.noteHeading')} onClick={() => formatNote('## ', '', true)}>
                H
              </button>
              <button className="mini" title={t('details.noteList')} aria-label={t('details.noteList')} onClick={() => formatNote('- ', '', true)}>
                •
              </button>
              <button className="mini" title={t('details.noteTodo')} aria-label={t('details.noteTodo')} onClick={() => formatNote('- [ ] ', '', true)}>
                ☐
              </button>
              <button className="mini" title={t('details.noteLink')} aria-label={t('details.noteLink')} onClick={() => formatNote('[', '](https://)')}>
                ↗
              </button>
            </div>
            <textarea
              ref={noteRef}
              className="note-editor"
              autoFocus
              aria-label={t('details.note')}
              value={noteDraft}
              placeholder={t('details.notePlaceholder')}
              onChange={(e) => setNoteDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setNoteDraft(null)
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) (e.target as HTMLTextAreaElement).blur()
              }}
              onBlur={() => {
                if (noteDraft !== node.note) exec({ type: 'set_note', sheet: s, node: node.id, note: noteDraft })
                // Close a moment later: a click on a button below must still find it where it was.
                setTimeout(() => setNoteDraft(null), 160)
              }}
            />
            {noteDraft.trim() && (
              <div className="note-preview" aria-label={t('details.notePreview')}>
                <small className="muted">{t('details.notePreview')}</small>
                <div className="note-view">
                  <Markdown source={noteDraft} onLink={() => {}} />
                </div>
              </div>
            )}
            <p className="muted small">{t('details.noteHint')}</p>
          </>
        )}
      </section>

      <TopicHandNote ctx={ctx} node={node} />

      <section data-section="tags">
        <h3>{t('details.tags')}</h3>
        <div className="chips">
          {node.tags.map((tag) => (
            <span key={tag} className="chip">
              #{tag}
              <button aria-label={`${t('details.remove')} ${tag}`} onClick={() => setTags((tags) => tags.filter((x) => x !== tag))}>
                ×
              </button>
            </span>
          ))}
          <input
            className="chip-input"
            list="all-tags"
            aria-label={t('details.addTag')}
            placeholder={t('details.addTag')}
            value={tagInput}
            onChange={(e) => (e.target.value.endsWith(',') ? addTag(e.target.value.slice(0, -1)) : setTagInput(e.target.value))}
            onKeyDown={(e) => e.key === 'Enter' && addTag(tagInput)}
            onBlur={() => tagInput && addTag(tagInput)}
          />
          <datalist id="all-tags">
            {allTags.map((x) => (
              <option key={x} value={x} />
            ))}
          </datalist>
        </div>
      </section>

      {(node.kind !== null || node.properties.length > 0) && (
        <section data-section="properties">
          <h3>{t('details.properties')}</h3>
          <div className="properties">
            {node.properties.map((p, i) => (
              // The key holds the values, so a change from elsewhere (undo) shows.
              <div key={`${i}/${p.name}/${p.value}`} className="property">
                <input
                  aria-label={`${t('details.property.name')} ${i + 1}`}
                  defaultValue={p.name}
                  onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                  onBlur={(e) => {
                    const name = e.target.value.trim()
                    // A property needs a name: an emptied one keeps its old.
                    if (!name) e.target.value = p.name
                    else if (name !== p.name) setProperties((all) => all.map((x, k) => (k === i ? { ...x, name } : x)))
                  }}
                />
                <input
                  aria-label={`${t('details.property.value')} ${p.name}`}
                  defaultValue={p.value}
                  onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                  onBlur={(e) => e.target.value !== p.value && setProperties((all) => all.map((x, k) => (k === i ? { ...x, value: e.target.value } : x)))}
                />
                <button className="mini" aria-label={`${t('details.remove')} ${p.name}`} title={t('details.remove')} onClick={() => setProperties((all) => all.filter((_, k) => k !== i))}>
                  ×
                </button>
              </div>
            ))}
            <form
              className="property"
              onSubmit={(e) => {
                e.preventDefault()
                const name = propName.trim()
                if (!name) return
                setProperties((all) => [...all, { name, value: propValue }])
                setPropName('')
                setPropValue('')
              }}
            >
              <input aria-label={t('details.property.newName')} placeholder={t('details.property.name')} value={propName} onChange={(e) => setPropName(e.target.value)} />
              <input aria-label={t('details.property.newValue')} placeholder={t('details.property.value')} value={propValue} onChange={(e) => setPropValue(e.target.value)} />
              <button className="mini" type="submit" disabled={!propName.trim()} aria-label={t('details.property.add')} title={t('details.property.add')}>
                +
              </button>
            </form>
          </div>
        </section>
      )}

      <section data-section="task">
        <header>
          <h3>{t('details.task')}</h3>
          <label className="inline">
            <input
              type="checkbox"
              checked={!!node.task}
              onChange={(e) => {
                if (!e.target.checked) return setTask(null)
                // The branch below comes along: every topic under it becomes a subtask.
                const commands = makeTasks(sheet, [node.id])
                exec(commands.length === 1 ? commands[0] : { type: 'batch', commands })
              }}
            />
            {t('details.isTask')}
          </label>
        </header>
        <label className="field" title={t('kanban.columnHint')}>
          <span>{t('kanban.column')}</span>
          <select
            aria-label={t('kanban.column')}
            value={node.column_status ?? ''}
            onChange={(e) => exec({ type: 'set_column_status', sheet: s, node: node.id, status: (e.target.value || null) as TaskStatus | null })}
          >
            <option value="">{t('kanban.noColumn')}</option>
            {STATUSES.map((st) => (
              <option key={st} value={st}>
                {t(`status.${st}`)}
              </option>
            ))}
          </select>
        </label>
        {node.task && (
          <div className="grid2">
            <label className="field">
              <span>{t('details.status')}</span>
              <select
                aria-label={t('details.status')}
                value={node.task.status}
                onChange={(e) => {
                  const status = e.target.value as TaskStatus
                  // Through the one place that also keeps the tasks above in step.
                  update((d) => {
                    const sh = d.sheets.find((x) => x.id === s)
                    return sh ? setStatus(sh, node.id, status, today()) : null
                  })
                }}
              >
                {STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {t(`status.${st}`)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>{t('details.priority')}</span>
              <select value={node.task.priority ?? ''} onChange={(e) => patchTask({ priority: e.target.value ? Number(e.target.value) : null })}>
                <option value="">–</option>
                {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>{t('details.start')}</span>
              <input type="date" value={node.task.start ?? ''} max={node.task.due ?? undefined} aria-invalid={dateInvalid || undefined} onChange={(e) => setDate('start', e.target.value)} />
            </label>
            <label className="field">
              <span>{t('details.due')}</span>
              <input type="date" value={node.task.due ?? ''} min={node.task.start ?? undefined} aria-invalid={dateInvalid || undefined} onChange={(e) => setDate('due', e.target.value)} />
            </label>
            <label className="field">
              <span>{t('task.project')}</span>
              <input key={`project/${node.id}/${node.task.project}`} list="all-projects" defaultValue={node.task.project} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} onBlur={(e) => e.target.value.trim() !== node.task!.project && patchTask({ project: e.target.value.trim() })} />
            </label>
            <label className="field">
              <span>{t('task.subject')}</span>
              <input key={`subject/${node.id}/${node.task.subject}`} list="all-subjects" title={t('task.subject.hint')} defaultValue={node.task.subject} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} onBlur={(e) => e.target.value.trim() !== node.task!.subject && patchTask({ subject: e.target.value.trim() })} />
            </label>
            <datalist id="all-projects">
              {taskNames.projects.map((x) => (
                <option key={x} value={x} />
              ))}
            </datalist>
            <datalist id="all-subjects">
              {taskNames.subjects.map((x) => (
                <option key={x} value={x} />
              ))}
            </datalist>
            {node.task.completed && (
              <p className="muted small span2">
                {t('details.completedOn')} {new Date(`${node.task.completed}T00:00`).toLocaleDateString()}
              </p>
            )}
            {subs && (
              <p className="muted small span2">
                {subs.done} {t('details.subtasksOf')} {subs.total} {t('details.subtasksDone')}
              </p>
            )}
            {dateInvalid && (
              <p className="field-error span2" role="alert">
                {t('details.dateOrder')}
              </p>
            )}
            <label className="field span2">
              <span>
                {t('details.progress')} {node.task.progress ?? 0} %
              </span>
              <input type="range" min={0} max={100} step={5} value={node.task.progress ?? 0} onChange={(e) => patchTask({ progress: Number(e.target.value) })} />
            </label>
            <div className="field span2">
              <span>{t('details.assignees')}</span>
              <div className="chips">
                {node.task.assignees.map((id) => personChip(id, () => patchTask((task) => ({ assignees: task.assignees.filter((x) => x !== id) }))))}
                {personPicker(node.task.assignees, (id) => patchTask((task) => ({ assignees: task.assignees.includes(id) ? task.assignees : [...task.assignees, id] })), t('details.assign'))}
              </div>
            </div>
          </div>
        )}
      </section>

      <section data-section="table">
        <header>
          <h3>{t('table.title')}</h3>
          {!node.table && (
            <button className="mini" onClick={() => edit((n) => ({ type: 'set_table', sheet: s, node: n.id, table: newTable() }))}>
              {t('table.add')}
            </button>
          )}
        </header>
        {node.table && <TableEditor table={node.table} title={node.text.split('\n')[0]} onChange={(table) => edit((n) => ({ type: 'set_table', sheet: s, node: n.id, table }))} />}
      </section>

      <section data-section="owners">
        <h3>{t('details.owners')}</h3>
        <div className="chips">
          {node.owners.map((id) => personChip(id, () => setOwners((owners) => owners.filter((x) => x !== id))))}
          {personPicker(node.owners, (id) => setOwners((owners) => (owners.includes(id) ? owners : [...owners, id])), t('details.addOwner'))}
        </div>
        {node.owners.length > 0 && node.children.length > 0 && <p className="muted small">{t('details.ownersBranch')}</p>}
        {inherited.from && (
          <p className="muted small">
            {t('details.ownersFrom')}{' '}
            <button className="link" onClick={() => ctx.goTo(s, inherited.from!)}>
              {sheet.nodes[inherited.from]?.text.split('\n')[0]}
            </button>
            : {inherited.owners.map((id) => doc.people[id]?.name).filter(Boolean).join(', ')}
          </p>
        )}
      </section>

      <section data-section="people">
        <h3>{t('details.people')}</h3>
        <div className="chips">
          {node.people.map((id) => personChip(id, () => setPeople((people) => people.filter((x) => x !== id))))}
          {personPicker(node.people, (id) => setPeople((people) => (people.includes(id) ? people : [...people, id])), t('details.addPerson'))}
        </div>
        {!people.length && (
          <p className="muted small">
            {t('details.noPeople')}{' '}
            {ctx.showPeople && (
              <button className="link" onClick={ctx.showPeople}>
                {t('details.openPeople')}
              </button>
            )}
          </p>
        )}
      </section>

      <section data-section="links">
        <h3>{t('details.links')}</h3>
        <ul className="link-list">
          {node.links.map((l) => {
            const target = l.target
            let label = l.title
            let broken = false
            let open = () => {}
            if (target.type === 'url') {
              const place = parsePlace(target.url)
              label ||= place?.kind === 'note' ? (place.heading ? `${place.name} › ${place.heading}` : place.name) : target.url
              broken = place?.kind === 'note' && !!ctx.notes && !ctx.notes.some((n) => n.toLowerCase() === place.name.toLowerCase())
              open = () => ctx.openUrl(target.url)
            } else if (target.type === 'node') {
              const found = findNode(doc, target.node)
              broken = !found
              label ||= found?.node.text ?? t('details.brokenLink')
              open = () => found && ctx.goTo(found.sheet.id, found.node.id)
            } else {
              const sh = doc.sheets.find((x) => x.id === target.sheet)
              broken = !sh
              label ||= sh?.name ?? t('details.brokenLink')
              open = () => sh?.roots[0] && ctx.goTo(sh.id, sh.roots[0])
            }
            return (
              <li key={l.id} className={broken ? 'broken' : undefined}>
                <button className="link" onClick={open} disabled={broken} title={broken ? t('details.brokenLink') : label}>
                  {target.type === 'url' ? (parsePlace(target.url)?.kind === 'note' ? '📝' : '↗') : target.type === 'sheet' ? '▦' : '→'} {label}
                </button>
                {broken && <span className="muted small">{t('details.brokenLink')}</span>}
                <button className="x" aria-label={`${t('details.remove')} ${label}`} onClick={() => exec({ type: 'remove_link', sheet: s, node: node.id, link: l.id })}>
                  ×
                </button>
              </li>
            )
          })}
        </ul>
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault()
            const u = url.trim()
            if (!u) return
            const full = linkAddress(u)
            if (!full) return setUrlInvalid(true)
            addLink({ type: 'url', url: full }, '')
            setUrl('')
          }}
        >
          <input
            aria-label={t('details.addUrl')}
            placeholder={t('details.addUrl')}
            value={url}
            aria-invalid={urlInvalid || undefined}
            onChange={(e) => {
              setUrl(e.target.value)
              setUrlInvalid(false)
            }}
          />
          <button className="mini" type="submit" aria-label={t('menu.addLink')} title={t('menu.addLink')}>
            +
          </button>
        </form>
        {urlInvalid && (
          <p className="field-error" role="alert">
            {t('details.urlInvalid')}
          </p>
        )}
        <input className="full" aria-label={t('details.linkTopic')} placeholder={t('details.linkTopic')} value={linkSearch} onChange={(e) => setLinkSearch(e.target.value)} />
        {!!ctx.projectMaps?.length && (
          <select
            className="full"
            aria-label={t('details.linkMap')}
            value=""
            onChange={(e) => e.target.value && addLink({ type: 'url', url: `map:${e.target.value}` }, e.target.value.replace(/\.mindmap$/i, ''))}
          >
            <option value="">+ {t('details.linkMap')}</option>
            {ctx.projectMaps.map((m) => (
              <option key={m} value={m}>
                {m.replace(/\.mindmap$/i, '')}
              </option>
            ))}
          </select>
        )}
        {(linkCandidates.length > 0 || sheetCandidates.length > 0 || noteCandidates.length > 0) && (
          <ul className="candidates">
            {sheetCandidates.map((sh) => (
              <li key={`s${sh.id}`}>
                <button
                  onClick={() => {
                    addLink({ type: 'sheet', sheet: sh.id }, '')
                    setLinkSearch('')
                  }}
                >
                  ▦ {sh.name} <span className="muted">· {t('details.linkSheet')}</span>
                </button>
              </li>
            ))}
            {noteCandidates.map((n) => (
              <li key={`n${n}`}>
                <button
                  onClick={() => {
                    addLink({ type: 'url', url: noteUrl(n) }, n.slice(n.lastIndexOf('/') + 1))
                    setLinkSearch('')
                  }}
                >
                  📝 {n.slice(n.lastIndexOf('/') + 1)} <span className="muted">· {t('details.linkNote')}</span>
                </button>
              </li>
            ))}
            {shownSections.map((s) => (
              <li key={`h${s.note}#${s.heading}`}>
                <button
                  onClick={() => {
                    addLink({ type: 'url', url: noteUrl(s.note, s.heading) }, `${s.note.slice(s.note.lastIndexOf('/') + 1)} › ${s.heading}`)
                    setLinkSearch('')
                  }}
                >
                  § {s.heading} <span className="muted">· {s.note.slice(s.note.lastIndexOf('/') + 1)}</span>
                </button>
              </li>
            ))}
            {linkCandidates.map((c) => (
              <li key={c.node}>
                <button
                  onClick={() => {
                    addLink({ type: 'node', sheet: c.sheet, node: c.node }, '')
                    setLinkSearch('')
                  }}
                >
                  {c.text} <span className="muted">· {c.sheetName}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section
        data-section="attachments"
        className={dragOver ? 'drop-active' : undefined}
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes('Files')) return
          e.preventDefault()
          setDragOver(true)
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragOver(false)
          if (e.dataTransfer.files.length) onAttach([...e.dataTransfer.files])
        }}
      >
        <header>
          <h3>{t('details.attachments')}</h3>
          <button className="mini" onClick={() => filePicker.current?.click()}>
            {t('details.attach')}
          </button>
        </header>
        <div className="record-buttons">
          {(['audio', 'video', 'screen'] as const).map((k) => (
            <button key={k} className="mini" disabled={recording} onClick={() => onRecord(k)} title={t(`record.menu${k[0].toUpperCase()}${k.slice(1)}` as 'record.menuAudio')}>
              <span className="rec-dot small" aria-hidden /> {t(`record.button.${k}`)}
            </button>
          ))}
        </div>
        <input
          ref={filePicker}
          type="file"
          multiple
          hidden
          aria-label={t('details.attach')}
          onChange={(e) => {
            if (e.target.files?.length) onAttach([...e.target.files])
            e.target.value = ''
          }}
        />
        {node.attachments.length === 0 && <p className="muted small drop-hint">{t('details.dropHint')}</p>}
        <ul className="attachments">
          {node.attachments.map((a, i) => {
            const url = assetUrl(a.asset)
            const remove = (
              <button className="x" aria-label={`${t('details.remove')} ${a.file_name}`} onClick={() => exec({ type: 'remove_attachment', sheet: s, node: node.id, attachment: a.id })}>
                ×
              </button>
            )
            const firstImage = node.attachments.findIndex((x) => x.kind === 'image') === i
            return (
              <li key={a.id} className={`attachment ${a.kind}`}>
                {a.kind === 'image' && (
                  <button className="thumb" onClick={() => setLightbox(a)} aria-label={`${t('details.enlarge')} ${a.file_name}`}>
                    <img src={url} alt={a.file_name} loading="lazy" />
                  </button>
                )}
                {a.kind === 'audio' && <audio controls preload="metadata" src={url} aria-label={a.file_name} />}
                {a.kind === 'video' && <video controls preload="metadata" src={url} aria-label={a.file_name} />}
                <div className="attachment-meta">
                  <span className="name" title={a.file_name}>
                    {a.kind === 'file' ? '📄 ' : ''}
                    {a.file_name}
                  </span>
                  <span className="muted small">
                    {formatBytes(a.size)}
                    {a.width && a.height ? ` · ${a.width}×${a.height}` : ''}
                    {a.duration_ms ? ` · ${Math.round(a.duration_ms / 1000)} s` : ''}
                  </span>
                  <span className="attachment-actions">
                    {a.kind === 'image' && !firstImage && (
                      <button
                        className="mini"
                        onClick={() =>
                          exec({
                            type: 'batch',
                            commands: [
                              { type: 'remove_attachment', sheet: s, node: node.id, attachment: a.id },
                              { type: 'add_attachment', sheet: s, node: node.id, index: 0, attachment: a },
                            ],
                          })
                        }
                      >
                        {t('details.coverImage')}
                      </button>
                    )}
                    {a.kind === 'image' && firstImage && <span className="muted small">{t('details.isCover')}</span>}
                    <button className="mini" onClick={() => onSaveAsset(a)}>
                      {t('details.saveAs')}
                    </button>
                  </span>
                </div>
                {remove}
              </li>
            )
          })}
        </ul>
      </section>
      {lightbox && (
        <div className="lightbox" role="dialog" aria-label={lightbox.file_name} onClick={() => setLightbox(null)} onKeyDown={(e) => e.key === 'Escape' && setLightbox(null)} tabIndex={-1} ref={(el) => el?.focus()}>
          <img src={assetUrl(lightbox.asset)} alt={lightbox.file_name} />
          <span>{lightbox.file_name}</span>
        </div>
      )}
    </div>
  )
}

/** The text of a linked note file, read from the note folder. */
function NoteFilePreview({ name, onLink }: { name: string; onLink: (url: string) => void }) {
  const [state, setState] = useState<{ name: string; text: string | null } | null>(null)
  useEffect(() => {
    let cancelled = false
    vault
      .read(name)
      .then((n) => !cancelled && setState({ name, text: n.exists ? n.content : null }))
      .catch(() => !cancelled && setState({ name, text: null }))
    return () => {
      cancelled = true
    }
  }, [name])
  if (!state || state.name !== name) return null
  if (state.text === null) return <p className="muted small">{t('notes.unreachable')}</p>
  return (
    <div className="note-view">
      <Markdown source={state.text.length > 1500 ? `${state.text.slice(0, 1500)} …` : state.text} onLink={onLink} />
    </div>
  )
}

/**
 * The handwritten note of a topic: a ruled pad in the details, next to the
 * typed note. Strokes are kept locally until the core has them, so quick
 * writing never loses a stroke.
 */
function TopicHandNote({ ctx, node }: { ctx: KnowledgeCtx; node: Node }) {
  const [open, setOpen] = useState(false)
  const [ink, setInk] = useState<Stroke[]>(node.note_ink)
  const latest = useRef(node.note_ink)
  useEffect(() => {
    latest.current = node.note_ink
    // The core's state replaces the local one once it arrives.
    // oxlint-disable-next-line react/set-state-in-effect
    setInk(node.note_ink)
  }, [node.note_ink])
  const save = (next: Stroke[]) => {
    latest.current = next
    setInk(next)
    void ctx.exec({ type: 'set_note_ink', sheet: ctx.sheet.id, node: node.id, ink: next })
  }
  const shown = open || ink.length > 0
  return (
    <section data-section="handnote">
      <header>
        <h3>{t('handnote.title')}</h3>
        {!shown && (
          <button className="mini" onClick={() => setOpen(true)} title={t('handnote.startHint')}>
            ✍ {t('handnote.start')}
          </button>
        )}
      </header>
      {shown && (
        <HandPad
          strokes={ink}
          onAdd={(s) => save([...latest.current, s])}
          onErase={(ids) => save(latest.current.filter((s) => !ids.includes(s.id)))}
          stabilizer={loadDraw().stabilizer}
          newId={newId}
          t={t}
        />
      )}
    </section>
  )
}
