import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react'
import { flushSync } from 'react-dom'
import type { Document } from '../generated/Document'
import type { NoteHit } from '../generated/NoteHit'
import type { NoteInfo } from '../generated/NoteInfo'
import { t } from '../i18n'
import { EditablePreview } from './EditablePreview'
import { Splitter } from './Splitter'
import { DEFAULT_LAYOUT, makeTasks, parseLayout, type NotesLayout } from './editing'
import { applyFormat, formatOfKey, type FormatKind } from './format'
import { FormatBar } from './FormatBar'
import { dailyName, leafName, linkAtCaret, suggest, vault, type NoteContent } from './vault'
import { ancestors, freeName, inMovedFolder, movedName, noteTree, parentOf, visibleRows } from './tree'
import { NoteTree, type FolderEdit } from './NoteTree'
import { NOTE_TEMPLATES, newNoteFrom, templateName, type NoteTemplate } from './templates'
import { ContextMenu } from '../commands/CommandPalette'
import { FilePreview } from './FilePreview'
import type { FileInfo } from '../generated/FileInfo'
import { headingKey, markdownLink, parsePlace, sheetUrl, topicUrl } from '../knowledge/places'

interface Props {
  path: string
  notes: NoteInfo[]
  /** Every folder below the note folder, also those without notes. */
  folders?: string[]
  /** Files of the folder that are no notes but can be shown. */
  files?: FileInfo[]
  /** Lets the user pick another note folder. */
  onChangeFolder: () => void
  /** Renames or moves a folder; links in the open document follow. */
  onRenameFolder: (name: string, to: string) => Promise<boolean>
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
  /** Tells what is shown: a note, a file, or nothing. */
  onShown?: (shown: NotesShown | null) => void
  /** Gives the AI panel the text being edited and a way to write it. */
  handle?: Ref<NotesHandle>
  onAskAi?: (kind: 'note' | 'file', path: string, question: string | null) => void
  /** Section of the current note to show (its heading). */
  anchor?: string | null
  /** A link to a section of a note: `onOpen` with the heading. */
  onOpenSection?: (name: string, heading: string) => void
}

export interface NotesShown {
  kind: 'note' | 'file'
  name: string
  /** For files: text, pdf, image, video or audio. */
  fileKind?: string
}

export interface NotesHandle {
  /** The text of the open note as it is being edited; null when none is open. */
  content: () => string | null
  /** Replaces the text of the open note and saves it. */
  write: (text: string) => Promise<void>
}

/** A suggestion while typing `[[`: a note, or a topic or sheet of the open document. */
type Suggestion = { key: string; label: string; sub: string; kind: 'note' | 'topic' | 'sheet'; note?: string; url?: string }

/** The note folder: list on the left, Markdown editor and preview, links back to the note. */
export function NotesView({ path, notes, folders, files, onChangeFolder, onRenameFolder, current, onOpen, onChanged, document: doc, onGoToTopic, onRename, onMap, onOpenUrl, onError, onClose, anchor, onOpenSection, onShown, handle, onAskAi }: Props) {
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
  const tree = useMemo(() => noteTree(notes, folders ?? [], files ?? []), [notes, folders, files])
  // A file shown in place of a note, and a folder being named in the tree.
  const [file, setFile] = useState<string | null>(null)
  const shownFile = (file && files?.find((f) => f.name === file)) || null
  const [folderEdit, setFolderEdit] = useState<FolderEdit | null>(null)
  const allFolders = useMemo(() => visibleRows(tree, new Set()).flatMap((r) => (r.kind === 'folder' ? [r.path] : [])), [tree])
  // The folders of the note shown open when it changes, so it can be seen
  // in the tree; afterwards they can be closed again like any other.
  const [revealed, setRevealed] = useState<string | null>(null)
  if (current !== revealed) {
    setRevealed(current)
    setFile(null)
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

  const shownName = shownFile?.name ?? note?.name ?? null
  const shownKind = shownFile ? shownFile.kind : null
  useEffect(() => {
    onShown?.(shownName ? { kind: shownKind ? 'file' : 'note', name: shownName, fileKind: shownKind ?? undefined } : null)
    // Only what is shown counts, not a new callback.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shownName, shownKind])
  useImperativeHandle(handle, () => ({
    content: () => (draftRef.current.name ? draftRef.current.text : null),
    write: async (text) => {
      const name = draftRef.current.name
      if (!name) return
      setDraft(text)
      setSaved(false)
      draftRef.current = { name, text, dirty: true }
      await flush()
    },
  }))

  /** A button of the format bar, for the text on the left. */
  const formatText = (kind: FormatKind) => {
    const el = editor.current
    if (!el) return
    const made = applyFormat(draft, el.selectionStart, el.selectionEnd, kind, { column: t('noteFormat.column'), text: t('noteFormat.linkText') })
    flushSync(() => edit(made.text, made.end))
    el.focus()
    el.setSelectionRange(made.start, made.end)
  }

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

  const openNote = (name: string) => {
    setFile(null)
    onOpen(name)
  }
  // The choice of templates, opened below the "+" button.
  const [newMenu, setNewMenu] = useState<{ x: number; y: number } | null>(null)
  /** A new note in `folder` (the note folder itself when empty) from a template, ready to be named. */
  const create = async (folder = '', template: NoteTemplate = 'blank') => {
    const from = newNoteFrom(template, new Date())
    const name = freeName(movedName(from.name, folder), notes.map((n) => n.name))
    try {
      await vault.create(name, from.content)
      onChanged()
      openNote(name)
      setRenaming(name)
    } catch (e) {
      onError(e)
    }
  }
  const createFolder = async (parent: string, name: string) => {
    try {
      await vault.createFolder(movedName(name, parent))
      onChanged()
    } catch (e) {
      onError(e)
    }
  }
  /** Renames or moves a folder; what is open or closed in it stays so under the new name. */
  const moveFolder = async (from: string, to: string) => {
    if (to === from) return
    await flush()
    if (!(await onRenameFolder(from, to))) return
    const follow = (p: string) => (p.toLowerCase() === from.toLowerCase() ? to : (inMovedFolder(p, from, to) ?? p))
    setClosed(new Set([...closed].map(follow)))
    if (file) setFile(follow(file))
    onChanged()
  }
  const moveNote = async (name: string, folder: string) => {
    const to = movedName(name, folder)
    if (name === current) await flush()
    if (!(await onRename(name, to))) return
    onChanged()
    if (name === current) onOpen(to)
  }
  /** What the menu of a note in the tree does. */
  const noteAction = async (action: 'rename' | 'duplicate' | 'copyLink' | 'copyText' | 'delete', name: string) => {
    try {
      if (action === 'rename') {
        openNote(name)
        setRenaming(name)
      } else if (action === 'duplicate') {
        if (name === current) await flush()
        const copy = freeName(`${name} ${t('notes.copySuffix')}`, notes.map((n) => n.name))
        await vault.create(copy, (await vault.read(name)).content)
        onChanged()
        openNote(copy)
        setRenaming(copy)
      } else if (action === 'copyLink') {
        await navigator.clipboard.writeText(`[[${name}]]`)
      } else if (action === 'copyText') {
        if (name === current) await flush()
        await navigator.clipboard.writeText((await vault.read(name)).content)
      } else {
        if (!window.confirm(t('notes.deleteConfirm').replace('{name}', name))) return
        if (name === current) draftRef.current.dirty = false
        await vault.remove(name)
        onChanged()
        if (name === current) onOpen(null)
      }
    } catch (e) {
      onError(e)
    }
  }
  /** Deletes a folder after saying what goes with it. */
  const removeFolder = async (folder: string) => {
    try {
      const holds = await vault.folderInfo(folder)
      const question = holds.notes + holds.files === 0 ? t('notes.folder.deleteEmpty') : t('notes.folder.deleteConfirm').replace('{notes}', String(holds.notes)).replace('{files}', String(holds.files))
      if (!window.confirm(question.replace('{name}', folder))) return
      // A note of the folder that is open must not be written back after it is gone.
      if (current && inMovedFolder(current, folder, folder)) {
        draftRef.current = { name: null, text: '', dirty: false }
        onOpen(null)
      }
      await vault.deleteFolder(folder)
      setClosed(new Set([...closed].filter((p) => p.toLowerCase() !== folder.toLowerCase() && !inMovedFolder(p, folder, folder))))
      onChanged()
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
          <button
            className="mini"
            aria-haspopup="menu"
            aria-expanded={!!newMenu}
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect()
              setNewMenu({ x: r.left, y: r.bottom + 2 })
            }}
            title={t('notes.newFrom')}
            aria-label={t('notes.new')}
          >
            +
          </button>
          {newMenu && <ContextMenu x={newMenu.x} y={newMenu.y} items={NOTE_TEMPLATES.map((id) => ({ label: templateName(id), run: () => void create('', id) }))} onClose={() => setNewMenu(null)} />}
          <button className="mini" onClick={() => (setListMode('tree'), setFilter(''), setFolderEdit({ kind: 'new', parent: '' }))} title={t('notes.folder.new')} aria-label={t('notes.folder.new')}>
            <svg width="15" height="13" viewBox="0 0 15 13" aria-hidden="true">
              <path d="M1 2.5a1 1 0 0 1 1-1h3.2l1.4 1.6H13a1 1 0 0 1 1 1V11a1 1 0 0 1-1 1H2a1 1 0 0 1-1-1Z" fill="none" stroke="currentColor" strokeWidth={1.2} strokeLinejoin="round" />
              <path d="M7.5 5.6v3.8M5.6 7.5h3.8" stroke="currentColor" strokeWidth={1.2} strokeLinecap="round" />
            </svg>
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
          <NoteTree
            tree={tree}
            folders={allFolders}
            closed={closed}
            onToggle={(path, open) => {
              const next = new Set(closed)
              if (open) next.delete(path)
              else next.add(path)
              setClosed(next)
            }}
            active={shownFile?.name ?? note?.name ?? null}
            onOpenNote={openNote}
            onOpenFile={(name) => setFile(name)}
            onNewNote={create}
            onNoteAction={noteAction}
            onAskAi={
              onAskAi &&
              ((kind, path, question) => {
                if (kind === 'note') openNote(path)
                else setFile(path)
                onAskAi(kind, path, question)
              })
            }
            edit={folderEdit}
            onEdit={setFolderEdit}
            onNamed={(edit, name) => (edit.kind === 'new' ? createFolder(edit.parent, name) : moveFolder(edit.path, movedName(name, parentOf(edit.path))))}
            onMove={(kind, path, folder) => (kind === 'folder' ? moveFolder(path, movedName(path, folder)) : moveNote(path, folder))}
            onDeleteFolder={removeFolder}
            empty={notes.length === 0 && allFolders.length === 0 && (files ?? []).length === 0}
          />
        )}
        {!asTree && (
        <ul>
          {shown.map((n) => (
            <li key={n.name}>
              <button className={n.name === note?.name ? 'active' : ''} onClick={() => openNote(n.name)} title={n.name}>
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
          <span className="notes-path">{path}</span>
          <button className="mini" onClick={() => flush().then(onChangeFolder)} title={t('notes.changeFolderHint')}>
            {t('notes.changeFolder')}
          </button>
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

      {shownFile ? (
        <FilePreview file={shownFile} onClose={() => setFile(null)} />
      ) : note ? (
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
                  // The note the name was asked for, not the one loaded: right after
                  // "new note" the previous note may still be the one shown.
                  const from = renaming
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
              title={t('notes.makeTask.hint')}
              disabled={layout.mode === 'preview'}
              // Keep the selection in the text while the button is pressed.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                const el = editor.current
                if (!el) return
                const made = makeTasks(draft, el.selectionStart, el.selectionEnd)
                if (made.text === draft) return
                // Render at once, so the new lines can be marked before anything else happens.
                flushSync(() => edit(made.text, made.end))
                el.focus()
                el.setSelectionRange(made.start, made.end)
              }}
            >
              {t('notes.makeTask')}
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
              <FormatBar onFormat={formatText} t={t} />
              <textarea
                ref={editor}
                aria-label={t('notes.text')}
                placeholder={t('notes.placeholder')}
                value={draft}
                spellCheck
                onChange={(e) => edit(e.target.value, e.target.selectionStart)}
                onBlur={() => setTimeout(() => setComplete(null), 150)}
                onKeyDown={(e) => {
                  const asked = formatOfKey(e)
                  if (asked) {
                    e.preventDefault()
                    e.stopPropagation()
                    formatText(asked)
                    return
                  }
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
