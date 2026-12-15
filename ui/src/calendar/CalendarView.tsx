// The task calendar: the tasks of the whole document on the days they are
// due, as a day, a week or a month. Filters narrow them down by person,
// status, priority and tag; dragging a task to another day changes its due
// date (a command like any other, so undo takes it back).

import { useEffect, useMemo, useRef, useState } from 'react'
import { ContextMenu, type MenuItem } from '../commands/CommandPalette'
import type { Command } from '../generated/Command'
import type { Document } from '../generated/Document'
import type { NoteTask } from '../generated/NoteTask'
import type { NoteTaskFields } from '../generated/NoteTaskFields'
import type { Task } from '../generated/Task'
import type { TaskStatus } from '../generated/TaskStatus'
import { Icon } from '../canvas/Icons'
import { locale, t } from '../i18n'
import { initials, personColor } from '../knowledge/context'
import { isClosed } from '../knowledge/tasks'
import { NoteTaskEditor } from './NoteTaskEditor'
import { addDays, collectTasks, dayOf, daysOf, filterTasks, isoWeek, movedTask, noteItems, noteWithStatus, NO_FILTER, optionsOf, shift, type CalFilter, type CalTask, type CalView, newSubtask } from './calendar'
import { loadKeys, progressOf, saveKeys, toggled } from '../knowledge/subtasks'
import { GROUPINGS, groupTasks, inboxPlace, pathText, placeKey, placeLabel, taskAt, type Grouping, type Place, type Words } from './places'
import { PlacePicker } from './PlacePicker'

interface Props {
  doc: Document
  exec: (command: Command) => unknown
  /** Today as `YYYY-MM-DD`. */
  today: string
  /** The task whose details the sidebar shows. */
  selected: { sheet: string; node: string } | null
  onSelect: (sheet: string, node: string) => void
  /** Shows the task's topic on its map. */
  onOpen: (sheet: string, node: string) => void
  /** The sheet shown behind the calendar: new tasks go there. */
  sheet: string
  /** Says why no task could be made. */
  onRefused: (message: string) => void
  /** The checkbox lines of the notes folder. */
  noteTasks: NoteTask[]
  /** Writes a task back into its note. */
  onNoteTask: (task: NoteTask, fields: NoteTaskFields) => void
  onOpenNote: (note: string) => void
  /** Adds a subtask below a task in a note. */
  onNoteSubtask: (task: NoteTask, text: string) => void
  /** The notes of the folder; null without one. */
  notes: string[] | null
  /** A new task in a note: at its end, or below a task there. */
  onNoteNew: (where: { note: string } | { under: NoteTask }, fields: NoteTaskFields) => Promise<NoteTask | null>
  onNoteRemove: (task: NoteTask) => void
  /** Reads what is typed for a new task (`+project @person !2 #tag`). */
  parseTask: (text: string) => Promise<NoteTaskFields>
  /** Takes back the last change of the document. */
  onUndo: () => void
  /** Says what happened, with one way to act on it. */
  say: (message: string, detail?: string, action?: { label: string; run: () => void }) => void
}

const RECENT = 'tasks.places'
const recentPlaces = (): Place[] => {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT) ?? '[]') as Place[]
    return Array.isArray(list) ? list.filter((p) => p && typeof p === 'object' && 'kind' in p).slice(0, 5) : []
  } catch {
    return []
  }
}
const rememberPlace = (place: Place) => {
  try {
    localStorage.setItem(RECENT, JSON.stringify([place, ...recentPlaces().filter((p) => placeKey(p) !== placeKey(place))].slice(0, 5)))
  } catch {
    // Without storage nothing is remembered.
  }
}
const rememberedGrouping = (): Grouping => {
  try {
    const g = localStorage.getItem('calendar.group') as Grouping
    return GROUPINGS.includes(g) ? g : 'none'
  } catch {
    return 'none'
  }
}

const STATUSES: TaskStatus[] = ['open', 'in_progress', 'blocked', 'done', 'cancelled']
const VIEWS: CalView[] = ['day', 'week', 'month']
/** How many tasks a day of the month view lists before "more". */
const MONTH_ROWS = 4

const lang = () => (locale === 'de' ? 'de-DE' : 'en-GB')
const date = (day: string) => new Date(`${day}T00:00:00Z`)
const fmt = (day: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(lang(), { ...options, timeZone: 'UTC' }).format(date(day))

const remembered = (): CalView => {
  try {
    const v = localStorage.getItem('calendar.view') as CalView
    return VIEWS.includes(v) ? v : 'week'
  } catch {
    return 'week'
  }
}

export function CalendarView({ doc, exec, today, selected, onSelect, onOpen, sheet, onRefused, noteTasks, onNoteTask, onOpenNote, onNoteSubtask, notes, onNoteNew, onNoteRemove, parseTask, onUndo, say }: Props) {
  const [view, setViewState] = useState<CalView>(remembered)
  const [anchor, setAnchor] = useState(today)
  const [filter, setFilter] = useState<CalFilter>(NO_FILTER)
  const [dragging, setDragging] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null)
  /** The task of a note whose form is open. */
  const [editing, setEditing] = useState<NoteTask | null>(null)
  /** The day a new task is being typed for. */
  const [adding, setAdding] = useState<string | null>(null)
  /** Tasks whose subtasks are folded away; kept between visits. */
  const [closed, setClosedState] = useState(() => loadKeys('calendar.folded'))
  const setClosed = (next: Set<string>) => (saveKeys('calendar.folded', next), setClosedState(next))
  /** The tasks of one day (or of none) without those that stand below their task in the same list. */
  const tops = (list: CalTask[]) => list.filter((x) => !x.parent || !list.some((y) => y.key === x.parent))
  /** The task a new subtask is being typed for. */
  const [subFor, setSubFor] = useState<string | null>(null)
  const addSub = (task: CalTask, text: string) => {
    setSubFor(null)
    if (!text.trim()) return
    if (task.note) return onNoteSubtask(task.note, text)
    const command = newSubtask(doc, task.sheet, task.node, text, crypto.randomUUID())
    if (command) exec(command)
  }

  const setView = (v: CalView) => {
    setViewState(v)
    try {
      localStorage.setItem('calendar.view', v)
    } catch {
      // Without storage the choice lasts for this session.
    }
  }

  const all = useMemo(() => [...collectTasks(doc), ...noteItems(noteTasks, Object.values(doc.people))], [doc, noteTasks])
  const options = useMemo(() => optionsOf(all), [all])
  const colors = useMemo(() => new Map(Object.values(doc.people).map((p) => [p.name, personColor(p.id, p.color)])), [doc])
  const tasks = useMemo(() => filterTasks(all, filter), [all, filter])
  const days = daysOf(view, anchor)
  const unscheduled = dayOf(tasks, null)
  const filtered = filter.people.length + filter.statuses.length + filter.priorities.length + filter.tags.length + filter.projects.length + filter.subjects.length > 0
  const key = (task: CalTask) => task.key
  const inbox = useMemo(() => inboxPlace(doc, sheet, notes, t('places.inboxNote')), [doc, sheet, notes])
  const suggested: Place | null = selected ? (all.some((x) => x.key === `${selected.sheet}/${selected.node}`) ? { kind: 'task', key: `${selected.sheet}/${selected.node}` } : null) : null

  /** The place chosen for the task being typed; null stands for the inbox. */
  const [place, setPlace] = useState<Place | null>(null)
  /** Where the list of places is open. */
  const [picker, setPicker] = useState<{ x: number; y: number } | null>(null)
  const [group, setGroupState] = useState<Grouping>(rememberedGrouping)
  const setGroup = (g: Grouping) => {
    setGroupState(g)
    try {
      localStorage.setItem('calendar.group', g)
    } catch {
      // Without storage the choice lasts for this session.
    }
  }
  /** The sign that follows the pointer while a task is dragged. */
  const hint = useRef<HTMLDivElement>(null)
  const words: Words = useMemo(() => ({ note: t('noteTask.note'), subtaskOf: t('places.subtaskOf'), noProject: t('places.noProject'), noPerson: t('places.noPerson'), status: (st) => t(`status.${st}`) }), [])
  const day2 = (day: string) => fmt(day, { weekday: 'short', day: 'numeric', month: 'numeric' })

  // Back to the text once the list of places is closed: the task is still being typed.
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (adding && !picker) field.current?.focus()
  }, [adding, picker])

  const startAdding = (day: string) => {
    setPlace(null)
    setPicker(null)
    setAdding(day)
  }

  /** Makes a task due on the day, at the place chosen, and says where it went. */
  const create = async (day: string, text: string) => {
    setAdding(null)
    setPicker(null)
    if (!text.trim()) return
    const target = place ?? inbox
    if (!target) return onRefused(t('calendar.new.refused'))
    let fields: NoteTaskFields
    try {
      fields = { ...(await parseTask(text)), due: day }
    } catch {
      return onRefused(t('calendar.new.refused'))
    }
    // A calendar narrowed to one project makes tasks of that project.
    if (!fields.project && filter.projects.length === 1) fields.project = filter.projects[0]
    const where = placeLabel(doc, all, target, words)
    const under = target.kind === 'task' ? all.find((x) => x.key === target.key) : undefined
    if (target.kind === 'task' && !under) return onRefused(t('calendar.new.refused'))
    if (target.kind === 'note' || under?.note) {
      const made = await onNoteNew(under?.note ? { under: under.note } : { note: (target as { note: string }).note }, fields)
      if (!made) return
      say(t('places.made').replace('{place}', where), undefined, { label: t('places.undo'), run: () => onNoteRemove(made) })
    } else {
      const id = crypto.randomUUID()
      const home = under ? { sheet: under.sheet, node: under.node } : (target as { sheet: string; node: string })
      const command = taskAt(doc, home.sheet, home.node, fields, id)
      if (!command) return onRefused(t('calendar.new.refused'))
      await exec(command)
      onSelect(home.sheet, id)
      say(t('places.made').replace('{place}', where), undefined, { label: t('places.undo'), run: onUndo })
    }
    if (place) rememberPlace(place)
  }

  const title =
    view === 'day'
      ? fmt(anchor, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
      : view === 'week'
        ? `${t('calendar.week')} ${isoWeek(anchor)} · ${fmt(days[0], { day: 'numeric', month: 'short' })} – ${fmt(days[6], { day: 'numeric', month: 'short', year: 'numeric' })}`
        : fmt(anchor, { month: 'long', year: 'numeric' })

  const toggle = <K extends keyof CalFilter>(kind: K, value: CalFilter[K][number]) =>
    setFilter((f) => {
      const list = f[kind] as (typeof value)[]
      return { ...f, [kind]: list.includes(value) ? list.filter((x) => x !== value) : [...list, value] }
    })

  /** Sets the day a task is due; null takes it off the calendar. Says so, with a way back. */
  const move = (task: CalTask, day: string | null) => {
    const before = task.task.due
    if (before === day) return
    const told = (day ? t('calendar.moved') : t('calendar.moved.none')).replace('{task}', task.title).replace('{day}', day ? day2(day) : '')
    if (task.note) {
      const moved = movedTask(task.note.fields, day)
      if (moved === task.note.fields) return
      onNoteTask(task.note, moved)
      // The line is looked up again when taking it back: it was rewritten meanwhile.
      say(told, undefined, { label: t('places.undo'), run: () => moveBack(task.key, before) })
      return
    }
    const moved = movedTask(task.task as Task, day)
    if (moved === task.task) return
    exec({ type: 'set_task', sheet: task.sheet, node: task.node, task: moved })
    say(told, undefined, { label: t('places.undo'), run: onUndo })
  }
  const latest = useRef(all)
  useEffect(() => {
    latest.current = all
  }, [all])
  const moveBack = (taskKey: string, day: string | null) => {
    const now = latest.current.find((x) => x.key === taskKey)
    if (now?.note) onNoteTask(now.note, movedTask(now.note.fields, day))
  }

  /** What dropping the dragged task on a day would do, for the sign at the pointer. */
  const dropWords = (task: CalTask | undefined, day: string | null) =>
    !task ? '' : task.task.due === day ? (day ? t('calendar.drag.stays').replace('{day}', day2(day)) : t('calendar.drag.staysNone')) : day ? t('calendar.drag.due').replace('{day}', day2(day)) : t('calendar.drag.none')
  const showHint = (e: React.DragEvent, text: string, same: boolean) => {
    const el = hint.current
    if (!el) return
    el.textContent = text
    el.classList.toggle('same', same)
    el.style.display = text ? 'block' : 'none'
    el.style.transform = `translate(${e.clientX + 14}px, ${e.clientY + 18}px)`
  }
  const hideHint = () => {
    if (hint.current) hint.current.style.display = 'none'
  }

  const dropProps = (day: string | null) => {
    const id = day ?? 'none'
    return {
      onDragOver: (e: React.DragEvent) => {
        if (!dragging) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
        const task = all.find((x) => key(x) === dragging)
        showHint(e, dropWords(task, day), task?.task.due === day)
        if (over !== id) setOver(id)
      },
      onDragLeave: (e: React.DragEvent) => {
        if (!(e.currentTarget as Element).contains(e.relatedTarget as Element | null)) setOver((o) => (o === id ? null : o))
      },
      onDrop: (e: React.DragEvent) => {
        e.preventDefault()
        const task = all.find((x) => key(x) === dragging)
        setDragging(null)
        setOver(null)
        hideHint()
        if (task) move(task, day)
      },
    }
  }

  const menuFor = (task: CalTask): MenuItem[] => [
    ...(task.note
      ? ([
          { label: t('noteTask.edit'), icon: 'pencil', run: () => setEditing(task.note!) },
          { label: t('noteTask.openNote'), icon: 'note', run: () => onOpenNote(task.note!.note) },
          { label: task.task.status === 'done' ? t('noteTask.reopen') : t('noteTask.done'), icon: 'check', run: () => onNoteTask(task.note!, noteWithStatus(task.note!.fields, task.task.status === 'done' ? 'open' : 'done', today)) },
        ] satisfies MenuItem[])
      : ([{ label: t('calendar.menu.open'), icon: 'map', run: () => onOpen(task.sheet, task.node) }] satisfies MenuItem[])),
    {
      label: t('subtasks.add'),
      run: () => {
        if (closed.has(task.key)) setClosed(toggled(closed, task.key))
        setSubFor(task.key)
      },
    },
    { label: '', separator: true, run: () => {} },
    { label: t('calendar.menu.today'), run: () => move(task, today) },
    { label: t('calendar.menu.tomorrow'), run: () => move(task, addDays(today, 1)) },
    { label: t('calendar.menu.plusDay'), disabled: !task.task.due, run: () => task.task.due && move(task, addDays(task.task.due, 1)) },
    { label: t('calendar.menu.plusWeek'), disabled: !task.task.due, run: () => task.task.due && move(task, addDays(task.task.due, 7)) },
    { label: t('calendar.menu.noDate'), disabled: !task.task.due, run: () => move(task, null) },
  ]

  const chip = (task: CalTask, detailed: boolean, above: string[] = []): React.ReactNode => {
    // Its subtasks, wherever they are due; a circle in the data is cut.
    const kids = above.includes(task.key) ? [] : all.filter((x) => x.parent === task.key)
    const progress = progressOf(all, task.key, (x) => x.task.status)
    const open = !closed.has(task.key)
    const overdue = !!task.task.due && task.task.due < today && !isClosed(task.task.status)
    const isSelected = !task.note && selected?.sheet === task.sheet && selected.node === task.node
    const where = pathText(task, words)
    // Below its task a subtask needs no way; the month has no room for one.
    const showPath = above.length === 0 && (view !== 'month' || task.task.due === null)
    return (
      <li key={key(task)} className="cal-item">
        <div className="cal-row">
        <button
          className={`cal-task st-${task.task.status} ${overdue ? 'overdue' : ''} ${isSelected ? 'selected' : ''} ${dragging === key(task) ? 'dragging' : ''} ${task.note ? 'from-note' : ''}`}
          data-task={task.key}
          draggable
          aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight Shift+F10"
          title={`${task.title} · ${t(`status.${task.task.status}`)}${overdue ? ` · ${t('calendar.overdue')}` : ''} · ${where}`}
          onDragStart={(e) => {
            e.dataTransfer.setData('text/plain', task.title)
            e.dataTransfer.effectAllowed = 'move'
            setDragging(key(task))
          }}
          onDragEnd={() => (setDragging(null), setOver(null), hideHint())}
          onClick={() => (task.note ? setEditing(task.note) : onSelect(task.sheet, task.node))}
          onDoubleClick={() => (task.note ? onOpenNote(task.note.note) : onOpen(task.sheet, task.node))}
          onContextMenu={(e) => (e.preventDefault(), setMenu({ x: e.clientX, y: e.clientY, items: menuFor(task) }))}
          onKeyDown={(e) => {
            // Without a mouse: ⌥← and ⌥→ move the task a day, the menu key or ⇧F10 opens its menu.
            if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && task.task.due) {
              e.preventDefault()
              move(task, addDays(task.task.due, e.key === 'ArrowRight' ? 1 : -1))
            } else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
              e.preventDefault()
              const box = e.currentTarget.getBoundingClientRect()
              setMenu({ x: box.left + 12, y: box.bottom, items: menuFor(task) })
            }
          }}
        >
          <span className="cal-dot" aria-hidden />
          {task.note && (
            <span className="cal-src" title={where}>
              <Icon name="note" />
            </span>
          )}
          <span className="cal-main">
            <span className="cal-text">{task.title}</span>
            {showPath && <span className="cal-path">{where}</span>}
          </span>
          {above.length > 0 && task.task.due && <span className="cal-when muted">{fmt(task.task.due, { day: 'numeric', month: 'numeric' })}</span>}
          {task.task.priority !== null && <span className="cal-prio">P{task.task.priority}</span>}
          {task.people.map((name) => (
            <span key={name} className="cal-person" style={{ background: colors.get(name) ?? personColor(name, '') }} title={name}>
              {initials(name)}
            </span>
          ))}
          {detailed && (
            <span className="cal-meta muted">
              {t(`status.${task.task.status}`)}
              {task.task.project ? ` · ${task.task.project}` : ''}
              {task.task.subject ? ` · ${task.task.subject}` : ''}
              {task.tags.length ? ` · ${task.tags.map((x) => `#${x}`).join(' ')}` : ''} · {where}
            </span>
          )}
        </button>
        {kids.length > 0 && (
          <button
            className="cal-fold"
            aria-expanded={open}
            aria-label={`${open ? t('subtasks.hide') : t('subtasks.show')}: ${task.title}`}
            title={`${open ? t('subtasks.hide') : t('subtasks.show')}${progress ? ` (${progress.done}/${progress.total})` : ''}`}
            onClick={() => setClosed(toggled(closed, task.key))}
          >
            {open ? '▾' : '▸'}
            {progress ? ` ${progress.done}/${progress.total}` : ` ${kids.length}`}
          </button>
        )}
        </div>
        {((open && kids.length > 0) || subFor === task.key) && (
          <ul className="cal-subs" aria-label={`${t('tasks.subtasks')}: ${task.title}`}>
            {open && kids.map((k) => chip(k, false, [...above, task.key]))}
            {subFor === task.key && (
              <li>
                <input
                  className="cal-new"
                  autoFocus
                  aria-label={t('subtasks.new')}
                  placeholder={t('subtasks.new')}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') e.currentTarget.value = ''
                    if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur()
                  }}
                  onBlur={(e) => addSub(task, e.target.value)}
                />
              </li>
            )}
          </ul>
        )}
      </li>
    )
  }

  const cell = (day: string) => {
    const list = dayOf(tasks, day)
    const limit = view === 'month' ? MONTH_ROWS : Infinity
    const outside = view === 'month' && day.slice(0, 7) !== anchor.slice(0, 7)
    return (
      <div
        key={day}
        className={`cal-day ${day === today ? 'today' : ''} ${outside ? 'outside' : ''} ${over === day ? 'drop' : ''}`}
        data-day={day}
        role="gridcell"
        aria-label={fmt(day, { weekday: 'long', day: 'numeric', month: 'long' })}
        title={t('calendar.new.hint')}
        // A double click on the free part of a day starts a new task there.
        onDoubleClick={(e) => !(e.target as Element).closest('button, input') && startAdding(day)}
        {...dropProps(day)}
      >
        <button
          className="cal-date"
          title={t('calendar.view.day')}
          onClick={() => {
            setAnchor(day)
            setView('day')
          }}
        >
          {view === 'month' ? fmt(day, day.endsWith('-01') ? { day: 'numeric', month: 'short' } : { day: 'numeric' }) : fmt(day, { weekday: 'short', day: 'numeric', month: 'numeric' })}
          {list.length > 0 && <span className="cal-count">{list.length}</span>}
        </button>
        <ul>
          {tops(list).slice(0, limit).map((x) => chip(x, view === 'day'))}
          {list.length > limit && (
            <li>
              <button
                className="cal-more"
                onClick={() => {
                  setAnchor(day)
                  setView('day')
                }}
              >
                {t('calendar.more').replace('{n}', String(list.length - limit))}
              </button>
            </li>
          )}
          {view === 'day' && list.length === 0 && adding !== day && <li className="muted cal-none">{t('calendar.none')}</li>}
          {adding === day && (
            <li
              className="cal-new-form"
              // WebKit (the app's web view) gives a clicked button no focus, so the field would
              // lose it to nothing and the form would close. A button here never takes the focus.
              onMouseDown={(e) => (e.target as Element).closest('button') && e.preventDefault()}
              onBlur={(e) => {
                // Leaving the form makes the task; an empty field makes none.
                if (e.currentTarget.contains(e.relatedTarget as Node | null)) return
                void create(day, e.currentTarget.querySelector<HTMLInputElement>('.cal-new')?.value ?? '')
              }}
            >
              <input
                className="cal-new"
                ref={field}
                autoFocus
                aria-label={t('calendar.new')}
                placeholder={t('calendar.new')}
                title={t('places.typing')}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void create(day, e.currentTarget.value)
                  if (e.key === 'Escape') {
                    e.currentTarget.value = ''
                    setAdding(null)
                    setPicker(null)
                  }
                }}
              />
              <button
                type="button"
                className="cal-place"
                aria-haspopup="dialog"
                aria-expanded={!!picker}
                title={t('places.choose')}
                onClick={(e) => {
                  const box = e.currentTarget.getBoundingClientRect()
                  setPicker(picker ? null : { x: box.left, y: box.bottom + 4 })
                }}
              >
                <span className="muted">{t('places.in')}</span> {place || inbox ? placeLabel(doc, all, (place ?? inbox)!, words) : t('places.nowhere')} ▾
              </button>
              {picker && (
                <PlacePicker
                  doc={doc}
                  tasks={all}
                  notes={notes}
                  words={words}
                  current={place ?? inbox}
                  inbox={inbox}
                  suggested={suggested}
                  recent={recentPlaces()}
                  x={picker.x}
                  y={picker.y}
                  onClose={() => setPicker(null)}
                  onPick={(chosen) => {
                    setPlace(chosen)
                    setPicker(null)
                  }}
                />
              )}
            </li>
          )}
        </ul>
        {adding !== day && (
          <button className="cal-add" aria-label={`${t('calendar.new')}: ${fmt(day, { day: 'numeric', month: 'long' })}`} title={t('calendar.new')} onClick={() => startAdding(day)}>
            +
          </button>
        )}
      </div>
    )
  }

  const chipGroup = <T extends string | number>(label: string, values: T[], chosen: T[], name: (v: T) => string, onToggle: (v: T) => void) =>
    values.length > 0 && (
      <div className="cal-filter" role="group" aria-label={label}>
        <span className="muted">{label}</span>
        {values.map((v) => (
          <button key={String(v)} className={`cal-chip ${chosen.includes(v) ? 'on' : ''}`} aria-pressed={chosen.includes(v)} onClick={() => onToggle(v)}>
            {name(v)}
          </button>
        ))}
      </div>
    )

  return (
    <div className={`calendar ${dragging ? 'dragging-on' : ''}`} onKeyDown={(e) => e.stopPropagation()}>
      <div className="cal-drag-hint" ref={hint} aria-hidden />
      <header className="cal-head">
        <h2>{t('calendar.title')}</h2>
        <div className="segmented cal-views" role="group" aria-label={t('calendar.title')}>
          {VIEWS.map((v) => (
            <button key={v} className={view === v ? 'on' : ''} aria-pressed={view === v} onClick={() => setView(v)}>
              {t(`calendar.view.${v}`)}
            </button>
          ))}
        </div>
        <button className="mini" aria-label={t('calendar.prev')} title={t('calendar.prev')} onClick={() => setAnchor(shift(view, anchor, -1))}>
          ‹
        </button>
        <button className="mini" onClick={() => setAnchor(today)}>
          {t('calendar.today')}
        </button>
        <button className="mini" aria-label={t('calendar.next')} title={t('calendar.next')} onClick={() => setAnchor(shift(view, anchor, 1))}>
          ›
        </button>
        <strong className="cal-title" aria-live="polite">
          {title}
        </strong>
        <span className="spacer" />
        <span className="muted small">
          {tasks.length} {t(tasks.length === 1 ? 'calendar.task' : 'calendar.tasks')}
          {filtered ? ` ${t('calendar.of')} ${all.length}` : ''}
        </span>
      </header>

      <div className="cal-filters">
        {chipGroup(t('calendar.filter.people'), options.people, filter.people, (name) => name, (v) => toggle('people', v))}
        {chipGroup(t('calendar.filter.status'), STATUSES, filter.statuses, (s) => t(`status.${s}`), (v) => toggle('statuses', v))}
        {chipGroup(t('calendar.filter.priority'), options.priorities, filter.priorities, (p) => (p ? `P${p}` : t('calendar.priority.none')), (v) => toggle('priorities', v))}
        {chipGroup(t('calendar.filter.tags'), options.tags, filter.tags, (tag) => `#${tag}`, (v) => toggle('tags', v))}
        {chipGroup(t('task.project'), options.projects, filter.projects, (name) => name, (v) => toggle('projects', v))}
        {chipGroup(t('task.subject'), options.subjects, filter.subjects, (name) => name, (v) => toggle('subjects', v))}
        {filtered && (
          <button className="mini" onClick={() => setFilter(NO_FILTER)}>
            {t('calendar.clear')}
          </button>
        )}
      </div>

      {all.length === 0 ? (
        <p className="muted cal-empty">{t('calendar.empty')}</p>
      ) : (
        <div className="cal-body">
          <div className={`cal-grid ${view}`} role="grid" aria-label={title}>
            {view === 'month' &&
              days.slice(0, 7).map((d) => (
                <div key={`h${d}`} className="cal-weekday muted" role="columnheader">
                  {fmt(d, { weekday: 'short' })}
                </div>
              ))}
            {days.map(cell)}
          </div>
          <aside className={`cal-unscheduled ${over === 'none' ? 'drop' : ''}`} aria-label={t('calendar.unscheduled')} {...dropProps(null)}>
            <h3>
              {t('calendar.unscheduled')} <span className="cal-count">{unscheduled.length}</span>
            </h3>
            <p className="muted small">{t('calendar.unscheduled.hint')}</p>
            <label className="cal-grouping muted small">
              {t('places.groupBy')}
              <select value={group} onChange={(e) => setGroup(e.target.value as Grouping)}>
                {GROUPINGS.map((g) => (
                  <option key={g} value={g}>
                    {t(`places.group.${g}`)}
                  </option>
                ))}
              </select>
            </label>
            {groupTasks(unscheduled, group, words).map((g) => (
              <section key={g.key} className="cal-group" aria-label={g.label || t('calendar.unscheduled')}>
                {g.label && (
                  <h4>
                    {g.label} <span className="cal-count">{g.tasks.length}</span>
                  </h4>
                )}
                <ul>{tops(g.tasks).map((x) => chip(x, false))}</ul>
              </section>
            ))}
          </aside>
        </div>
      )}
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={() => setMenu(null)} />}
      {editing && (
        <NoteTaskEditor
          task={editing}
          options={options}
          directory={Object.values(doc.people).map((p) => p.name)}
          today={today}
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
