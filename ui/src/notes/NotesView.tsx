import { useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { Document } from '../generated/Document'
import type { NoteHit } from '../generated/NoteHit'
import type { NoteInfo } from '../generated/NoteInfo'
import { t } from '../i18n'
import { EditablePreview } from './EditablePreview'
import { Splitter } from './Splitter'
import { DEFAULT_LAYOUT, parseLayout, type NotesLayout } from './editing'
import { dailyName, leafName, linkAtCaret, suggest, vault, type NoteContent } from './vault'
import { ancestors, noteTree, visibleRows } from './tree'
import { headingKey, markdownLink, parsePlace, sheetUrl, topicUrl } from '../knowledge/places'

interface Props {
  path: string
  notes: NoteInfo[]
  /** Every folder below the note folder, also those without notes. */
  folders?: string[]
  /** The note shown; null shows the hint to pick or create one. */
  current: string | null
  onOpen: (name: string | null) => void
  /** The list changed (created, renamed, deleted). */
  onChanged: () => void
  /** The open document, to list topics that use the note. */
  document: Document
  onGoToTopic: (sheet: string, node: string) => void
  onRename: (name: string, to: string) => Promise<boolean>
  onMap: (name: string) => void
  onOpenUrl: (url: string) => void
  onError: (e: unknown) => void
  onClose: () => void
  /** Section of the current note to show (its heading). */
  anchor?: string | null
  /** A link to a section of a note: `onOpen` with the heading. */
  onOpenSection?: (name: string, heading: string) => void
}

/** A suggestion while typing `[[`: a note, or a topic or sheet of the open document. */
type Suggestion = { key: string; label: string; sub: string; kind: 'note' | 'topic' | 'sheet'; note?: string; url?: string }

/** The note folder: list on the left, Markdown editor and preview, links back to the note. */
export function NotesView({ path, notes, folders, current, onOpen, onChanged, document: doc, onGoToTopic, onRename, onMap, onOpenUrl, onError, onClose, anchor, onOpenSection }: Props) {
  const [filter, setFilter] = useState('')
  const [foundHits, setHits] = useState<NoteHit[] | null>(null)
  // The list as folders with their notes, or flat; which folders are closed. Both are remembered.
  const [listMode, setListModeState] = useState<'tree' | 'list'>(() => {
    try {
      return localStorage.getItem('notes.listMode') === 'list' ? 'list' : 'tree'
    } catch {
      return 'tree'
    }
  })
  const [closed, setClosedState] = useState<ReadonlySet<string>>(() => {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem('notes.closedFolders') ?? '[]')
      return new Set(Array.isArray(stored) ? stored.filter((x): x is string => typeof x === 'string') : [])
    } catch {
      return new Set()
    }
  })
  const remember = (key: string, value: string) => {
    try {
      localStorage.setItem(key, value)
    } catch {
      // Without storage the choice lasts for this session.
    }
  }
  const setListMode = (mode: 'tree' | 'list') => {
    setListModeState(mode)
    remember('notes.listMode', mode)
  }
  const setClosed = (next: ReadonlySet<string>) => {
    setClosedState(next)
    remember('notes.closedFolders', JSON.stringify([...next]))
  }
  const tree = useMemo(() => noteTree(notes, folders ?? []), [notes, folders])
  const allFolders = useMemo(() => visibleRows(tree, new Set()).flatMap((r) => (r.kind === 'folder' ? [r.path] : [])), [tree])
  // The folders of the note shown open when it changes, so it can be seen
  // in the tree; afterwards they can be closed again like any other.
  const [revealed, setRevealed] = useState<string | null>(null)
  if (current !== revealed) {
    setRevealed(current)
    const mine = current ? ancestors(current).map((p) => p.toLowerCase()) : []
    if ([...closed].some((p) => mine.includes(p.toLowerCase()))) setClosedState(new Set([...closed].filter((p) => !mine.includes(p.toLowerCase()))))
  }
  const [loaded, setNote] = useState<NoteContent | null>(null)
  // Results and the loaded note only count while they match what is asked for.
  const hits = filter.trim().length < 2 ? null : foundHits
  const note = current ? loaded : null
  const [draft, setDraft] = useState('')
  const [saved, setSaved] = useState(true)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [complete, setComplete] = useState<{ start: number; items: Suggestion[]; index: number } | null>(null)
  const readRef = useRef<HTMLDivElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  // Widths of the panes and what is shown, remembered between sessions.
  const [layout, setLayoutState] = useState<NotesLayout>(() => {
    try {
      return parseLayout(localStorage.getItem('notes.layout'))
    } catch {
      return DEFAULT_LAYOUT
    }
  })
  const setLayout = (change: Partial<NotesLayout>) =>
    setLayoutState((old) => {
      const next = { ...old, ...change }
      try {
        localStorage.setItem('notes.layout', JSON.stringify(next))
      } catch {
        // Without storage the layout lasts for this session.
      }
      return next
    })
  const editor = useRef<HTMLTextAreaElement>(null)
  const draftRef = useRef({ name: null as string | null, text: '', dirty: false })

  // Full-text search runs in the core once something is typed.
  useEffect(() => {
    const q = filter.trim()
    if (q.length < 2) return
    let cancelled = false
    const timer = setTimeout(() => vault.search(q).then((h) => !cancelled && setHits(h)).catch(() => {}), 150)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [filter, notes])

  const load = (name: string) =>
    vault
      .read(name)
      .then((n) => {
        setNote(n)
        setDraft(n.content)
        setSaved(true)
        draftRef.current = { name: n.name, text: n.content, dirty: false }
        if (n.name !== name) onOpen(n.name)
      })
      .catch(onError)

  /** Writes the draft if it changed; creating the file on first save. */
  const flush = async () => {
    const d = draftRef.current
    if (!d.name || !d.dirty) return
    d.dirty = false
    try {
      await vault.write(d.name, d.text)
      setSaved(true)
      if (!notes.some((n) => n.name === d.name)) onChanged()
    } catch (e) {
      d.dirty = true
      onError(e)
    }
  }

  useEffect(() => {
    if (!current) return
    let cancelled = false
    // Saving the previous note and reading the next one are both asynchronous.
    // oxlint-disable-next-line react/set-state-in-effect
    flush().then(() => {
      if (!cancelled) load(current)
    })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current])

  // Save a moment after typing stops, and when the view goes away.
  useEffect(() => {
    if (saved) return
    const timer = setTimeout(flush, 800)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, saved])
  useEffect(
    () => () => {
      flush()
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  const edit = (text: string, caret: number) => {
    setDraft(text)
    setSaved(false)
    draftRef.current = { name: note?.name ?? current, text, dirty: true }
    const link = linkAtCaret(text, caret)
    const noteItems: Suggestion[] = link
      ? suggest(notes, link.query)
          .filter((n) => n !== note?.name)
          .map((n) => ({ key: `n:${n}`, label: leafName(n), sub: n.includes('/') ? n.slice(0, n.lastIndexOf('/')) : '', kind: 'note', note: n }))
      : []
    // Topics and sheets of the open document join once two letters are typed.
    const q = link ? link.query.trim().toLowerCase() : ''
    const places: Suggestion[] = []
    if (q.length >= 2) {
      for (const s of doc.sheets) {
        if (s.name.toLowerCase().includes(q)) places.push({ key: `s:${s.id}`, label: s.name, sub: t('notes.sheet'), kind: 'sheet', url: sheetUrl(s.id) })
        for (const n of Object.values(s.nodes)) {
          const text = n.text.split('\n')[0]
          if (text.toLowerCase().includes(q)) places.push({ key: `t:${n.id}`, label: text, sub: `${t('notes.topic')} · ${s.name}`, kind: 'topic', url: topicUrl(s.id, n.id) })
        }
      }
    }
    const items = [...noteItems, ...places.slice(0, 6)]
    setComplete(link && items.length ? { start: link.start, items, index: 0 } : null)
  }

  const pick = (item: Suggestion) => {
    const el = editor.current
    if (!el || !complete) return
    if (item.kind !== 'note') return pickPlace(item)
    const name = item.note!
    const caret = el.selectionStart
    // Short name when it is unique, like Obsidian.
    const short = notes.filter((n) => leafName(n.name).toLowerCase() === leafName(name).toLowerCase()).length === 1 ? leafName(name) : name
    const closed = draft.slice(caret, caret + 2) === ']]'
    const text = draft.slice(0, complete.start) + short + (closed ? '' : ']]') + draft.slice(caret)
    const at = complete.start + short.length + 2
    // Apply at once and put the caret behind the link, so typing simply continues.
    flushSync(() => {
      edit(text, at)
      setComplete(null)
    })
    el.focus()
    el.setSelectionRange(at, at)
  }

  /** A topic or sheet replaces the typed `[[…` by a Markdown link to it. */
  const pickPlace = (item: Suggestion) => {
    const el = editor.current
    if (!el || !complete) return
    const caret = el.selectionStart
    const closed = draft.slice(caret, caret + 2) === ']]'
    const link = markdownLink(item.label, item.url!)
    const start = complete.start - 2
    const text = draft.slice(0, start) + link + draft.slice(closed ? caret + 2 : caret)
    const at = start + link.length
    flushSync(() => {
      edit(text, at)
      setComplete(null)
    })
    el.focus()
    el.setSelectionRange(at, at)
  }

  const follow = (url: string) => {
    const place = parsePlace(url)
    if (place?.kind !== 'note') return flush().then(() => onOpenUrl(url))
    flush().then(() => (place.heading && onOpenSection ? onOpenSection(place.name, place.heading) : onOpen(place.name)))
  }

  // Show the section a link asked for, once the note is on screen.
  useEffect(() => {
    if (!anchor || !note || !readRef.current) return
    const el = readRef.current.querySelector(`[data-heading="${CSS.escape(headingKey(anchor))}"]`)
    if (!el) return
    el.scrollIntoView({ block: 'start' })
    el.classList.add('flash')
    const timer = setTimeout(() => el.classList.remove('flash'), 1600)
    return () => clearTimeout(timer)
  }, [anchor, note])

  const create = async () => {
    const base = t('notes.untitled')
    let name = base
    for (let i = 2; notes.some((n) => n.name.toLowerCase() === name.toLowerCase()); i++) name = `${base} ${i}`
    try {
      await vault.create(name, '')
      onChanged()
      onOpen(name)
      setRenaming(name)
    } catch (e) {
      onError(e)
    }
  }

  const topics = useMemo(() => {
    if (!note) return []
    const name = note.name.toLowerCase()
    const leaf = leafName(note.name).toLowerCase()
    const out: { sheet: string; sheetName: string; node: string; text: string }[] = []
    for (const s of doc.sheets) {
      for (const n of Object.values(s.nodes)) {
        const ref = n.note_ref?.toLowerCase()
        const inNote = [...n.note.matchAll(/\[\[([^\]|#\n]+)/g)].some((m) => [name, leaf].includes(m[1].trim().toLowerCase()))
        // Topics that link to the note or one of its sections.
        const linked = n.links.some((l) => {
          const p = l.target.type === 'url' ? parsePlace(l.target.url) : null
          return p?.kind === 'note' && [name, leaf].includes(p.name.toLowerCase())
        })
        if (ref === name || inNote || linked) out.push({ sheet: s.id, sheetName: s.name, node: n.id, text: n.text.split('\n')[0] })
      }
    }
    return out
  }, [doc, note])

  const shown = hits ? hits.map((h) => ({ name: h.note, snippet: h.snippet })) : notes.filter((n) => n.name.toLowerCase().includes(filter.trim().toLowerCase())).map((n) => ({ name: n.name, snippet: '' }))
  const missing = note ? note.links.filter((l) => !l.note).map((l) => l.target) : []
  // While something is searched the matches are a flat list, whatever the folder.
  const asTree = listMode === 'tree' && !filter.trim()

  return (
    <div className="notes-view" onKeyDown={(e) => e.stopPropagation()}>
      <aside className="notes-list" style={{ width: layout.list }}>
        <header>
          <input placeholder={t('notes.filter')} aria-label={t('notes.filter')} value={filter} onChange={(e) => setFilter(e.target.value)} />
          <button className="mini" onClick={create} title={t('notes.new')}>
            +
          </button>
        </header>
        <button className="mini notes-daily" onClick={() => onOpen(dailyName(new Date(), t('notes.dailyFolder')))}>
          {t('notes.daily')}
        </button>
        <div className="notes-listmode">
          <div className="segmented" role="group" aria-label={t('notes.listMode')}>
            {(['tree', 'list'] as const).map((m) => (
              <button key={m} className={listMode === m ? 'on' : ''} aria-pressed={listMode === m} onClick={() => setListMode(m)}>
                {t(`notes.listMode.${m}`)}
              </button>
            ))}
          </div>
          {asTree && allFolders.length > 0 && (
            <button className="mini" onClick={() => setClosed(closed.size ? new Set() : new Set(allFolders))}>
              {closed.size ? t('notes.expandAll') : t('notes.collapseAll')}
            </button>
          )}
        </div>
        {asTree && (
          <ul className="notes-tree" role="tree" aria-label={t('notes.listMode.tree')}>
            {visibleRows(tree, closed).map((row) =>
              row.kind === 'folder' ? (
                <li key={`f:${row.path}`} role="none">
                  <button
                    className="tree-row folder"
                    role="treeitem"
                    aria-expanded={row.open}
                    aria-level={row.depth + 1}
                    style={{ paddingLeft: 6 + row.depth * 14 }}
                    title={row.path}
                    onClick={() => {
                      const next = new Set(closed)
                      if (row.open) next.add(row.path)
                      else next.delete(row.path)
                      setClosed(next)
                    }}
                  >
                    <svg className={`chevron ${row.open ? 'open' : ''}`} width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                      <path d="M4 2.5 8 6 4 9.5" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    <span className="tree-name">{row.name}</span>
                    <span className="tree-count" title={`${row.count} ${t(row.count === 1 ? 'notes.one' : 'notes.many')}`}>
                      {row.count}
                    </span>
                  </button>
                </li>
              ) : (
                <li key={`n:${row.path}`} role="none">
                  <button className={`tree-row ${row.path === note?.name ? 'active' : ''}`} role="treeitem" aria-level={row.depth + 1} aria-selected={row.path === note?.name} style={{ paddingLeft: 6 + row.depth * 14 + 16 }} title={row.path} onClick={() => onOpen(row.path)}>
                    <span className="tree-name">{row.name}</span>
                  </button>
                </li>
              ),
            )}
            {notes.length === 0 && allFolders.length === 0 && <li className="muted small notes-empty">{t('notes.emptyFolder')}</li>}
          </ul>
        )}
        {!asTree && (
        <ul>
          {shown.map((n) => (
            <li key={n.name}>
              <button className={n.name === note?.name ? 'active' : ''} onClick={() => onOpen(n.name)} title={n.name}>
                <span>{leafName(n.name)}</span>
                {n.name.includes('/') && <small>{n.name.slice(0, n.name.lastIndexOf('/'))}</small>}
                {n.snippet && <small className="snippet">{n.snippet}</small>}
              </button>
            </li>
          ))}
          {shown.length === 0 && <li className="muted small notes-empty">{notes.length ? t('notes.noMatch') : t('notes.emptyFolder')}</li>}
        </ul>
        )}
        <footer className="muted small" title={path}>
          {path}
        </footer>
      </aside>
      <Splitter
        value={layout.list}
        min={160}
        max={480}
        step={16}
        fromDrag={(start, dx) => start + dx}
        onChange={(list) => setLayout({ list })}
        onReset={() => setLayout({ list: DEFAULT_LAYOUT.list })}
        label={t('notes.resizeList')}
      />

      {note ? (
        <section className="note-pane">
          <header>
            {renaming !== null ? (
              <input
                className="note-title"
                autoFocus
                aria-label={t('notes.rename')}
                defaultValue={renaming}
                onFocus={(e) => e.target.select()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
                  if (e.key === 'Escape') setRenaming(null)
                }}
                onBlur={async (e) => {
                  const to = e.target.value.trim()
                  const from = note.name
                  setRenaming(null)
                  if (!to || to === from) return
                  await flush()
                  if (await onRename(from, to)) {
                    onChanged()
                    onOpen(to)
                  }
                }}
              />
            ) : (
              <h2 onDoubleClick={() => setRenaming(note.name)} title={t('notes.renameHint')}>
                {note.name}
              </h2>
            )}
            <span className="muted small" role="status">
              {!note.exists && saved ? t('notes.notYet') : saved ? t('save.saved') : t('save.saving')}
            </span>
            <span className="spacer" />
            <div className="segmented note-modes" role="group" aria-label={t('notes.modeLabel')}>
              {(['text', 'both', 'preview'] as const).map((m) => (
                <button key={m} type="button" className={layout.mode === m ? 'on' : ''} aria-pressed={layout.mode === m} onClick={() => setLayout({ mode: m })}>
                  {t(`notes.mode.${m}`)}
                </button>
              ))}
            </div>
            <button className="mini" onClick={() => setRenaming(note.name)}>
              {t('notes.rename')}
            </button>
            <button className="mini" onClick={() => flush().then(() => onMap(note.name))} disabled={!note.exists && saved} title={t('notes.mapHint')}>
              {t('notes.map')}
            </button>
            <button
              className="mini"
              disabled={!note.exists && saved}
              onClick={async () => {
                if (!window.confirm(t('notes.deleteConfirm').replace('{name}', note.name))) return
                draftRef.current.dirty = false
                await vault.remove(note.name).catch(onError)
                onChanged()
                onOpen(null)
              }}
            >
              {t('notes.delete')}
            </button>
            <button className="mini" onClick={onClose}>
              {t('notes.toMap')}
            </button>
          </header>
          <div className={`note-body mode-${layout.mode}`} ref={bodyRef} style={{ ['--split' as string]: `${layout.split * 100}%` }}>
            <div className="note-edit" hidden={layout.mode === 'preview'}>
              <textarea
                ref={editor}
                aria-label={t('notes.text')}
                placeholder={t('notes.placeholder')}
                value={draft}
                spellCheck
                onChange={(e) => edit(e.target.value, e.target.selectionStart)}
                onBlur={() => setTimeout(() => setComplete(null), 150)}
                onKeyDown={(e) => {
                  if (!complete) return
                  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                    e.preventDefault()
                    const d = e.key === 'ArrowDown' ? 1 : -1
                    setComplete({ ...complete, index: (complete.index + d + complete.items.length) % complete.items.length })
                  } else if (e.key === 'Enter' || e.key === 'Tab') {
                    e.preventDefault()
                    pick(complete.items[complete.index])
                  } else if (e.key === 'Escape') {
                    setComplete(null)
                  }
                }}
              />
              {complete && (
                <ul className="note-complete" role="listbox" aria-label={t('notes.linkTo')}>
                  {complete.items.map((item, i) => (
                    <li key={item.key} role="option" aria-selected={i === complete.index} className={`${i === complete.index ? 'active' : ''} ${item.kind}`} onMouseDown={(e) => (e.preventDefault(), pick(item))}>
                      {item.kind === 'topic' ? '◉ ' : item.kind === 'sheet' ? '▦ ' : ''}
                      {item.label}
                      {item.sub && <small> {item.sub}</small>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {layout.mode === 'both' && (
              <Splitter
                value={layout.split}
                min={0.2}
                max={0.8}
                step={0.05}
                fromDrag={(start, dx) => start + dx / Math.max(1, bodyRef.current?.clientWidth ?? 1)}
                onChange={(split) => setLayout({ split })}
                onReset={() => setLayout({ split: DEFAULT_LAYOUT.split })}
                label={t('notes.resizeSplit')}
              />
            )}
            <div className="note-read" ref={readRef} hidden={layout.mode === 'text'}>
              <EditablePreview source={draft} onChange={(text) => edit(text, 0)} onLink={follow} t={t} note={note.name} />
              {missing.length > 0 && (
                <p className="muted small">
                  {t('notes.missing')} {missing.map((m) => `[[${m}]]`).join(', ')}
                </p>
              )}
              <section className="note-backlinks">
                <h3>
                  {t('notes.backlinks')} ({note.backlinks.length + topics.length})
                </h3>
                {note.backlinks.map((b, i) => (
                  <button key={`n${i}`} onClick={() => follow(`note:${b.note}`)}>
                    <strong>{leafName(b.note)}</strong>
                    <span>{b.snippet.replace(/\[([^\]]+)\]\([^)\s]+\)/g, '$1')}</span>
                  </button>
                ))}
                {topics.map((x) => (
                  <button key={x.node} onClick={() => flush().then(() => onGoToTopic(x.sheet, x.node))}>
                    <strong>◉ {x.text}</strong>
                    <span>
                      {t('notes.onSheet')} {x.sheetName}
                    </span>
                  </button>
                ))}
                {note.backlinks.length + topics.length === 0 && <p className="muted small">{t('notes.noBacklinks')}</p>}
              </section>
            </div>
          </div>
        </section>
      ) : (
        <section className="note-pane note-none">
          <p>{t('notes.pick')}</p>
          <p className="muted small">{t('notes.pickHint')}</p>
          <button className="mini" onClick={onClose}>
            {t('notes.toMap')}
          </button>
        </section>
      )}
    </div>
  )
}
