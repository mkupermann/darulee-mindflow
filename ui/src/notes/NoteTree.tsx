// The note folder drawn as a tree: folders that open and close, the notes and
// files in them. Folders are made, renamed, moved and deleted here; notes and
// folders move by dragging onto a folder or through the menu.

import { askItems } from '../ai/menu'
import { useState } from 'react'
import { ContextMenu, type MenuItem } from '../commands/CommandPalette'
import { t } from '../i18n'
import { canMove, parentOf, visibleRows, type Folder, type TreeRow } from './tree'
import { NOTE_TEMPLATES, templateName, type NoteTemplate } from './templates'

/** A folder being named: a new one below `parent`, or the existing folder `path`. */
export type FolderEdit = { kind: 'new'; parent: string } | { kind: 'rename'; path: string }

interface Props {
  tree: Folder
  /** Every folder path, for the "move to" menu. */
  folders: string[]
  closed: ReadonlySet<string>
  onToggle: (path: string, open: boolean) => void
  /** The note or file shown. */
  active: string | null
  onOpenNote: (name: string) => void
  onOpenFile: (name: string) => void
  onNewNote: (folder: string, template: NoteTemplate) => void
  /** What the menu of a note offers beside moving it. */
  onNoteAction?: (action: 'rename' | 'duplicate' | 'copyLink' | 'copyText' | 'delete', path: string) => void
  /** Ask the AI about a note or file; null lets the user type the question. */
  onAskAi?: (kind: 'note' | 'file', path: string, question: string | null) => void
  edit: FolderEdit | null
  onEdit: (edit: FolderEdit | null) => void
  /** The name typed for the folder being named (`edit`). */
  onNamed: (edit: FolderEdit, name: string) => void
  onMove: (kind: 'note' | 'folder', path: string, folder: string) => void
  onDeleteFolder: (path: string) => void
  empty: boolean
}

const INDENT = 14

export function NoteTree({ tree, folders, closed, onToggle, active, onOpenNote, onOpenFile, onNewNote, onNoteAction, onAskAi, edit, onEdit, onNamed, onMove, onDeleteFolder, empty }: Props) {
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null)
  const [drag, setDrag] = useState<{ kind: 'note' | 'folder'; path: string } | null>(null)
  // The folder a drop would go to; '' is the note folder itself.
  const [over, setOver] = useState<string | null>(null)

  const moveItems = (kind: 'note' | 'folder', path: string): MenuItem => {
    const targets = ['', ...folders].filter((f) => canMove(kind, path, f))
    return {
      label: t('notes.moveTo'),
      disabled: targets.length === 0,
      run: () => {},
      children: targets.map((f) => ({ label: f || t('notes.rootFolder'), run: () => onMove(kind, path, f) })),
    }
  }
  const itemsFor = (row: TreeRow): MenuItem[] =>
    row.kind === 'folder'
      ? [
          { label: t('notes.folder.newNote'), run: () => {}, children: NOTE_TEMPLATES.map((id) => ({ label: templateName(id), run: () => onNewNote(row.path, id) })) },
          { label: t('notes.folder.newSub'), run: () => (onToggle(row.path, true), onEdit({ kind: 'new', parent: row.path })) },
          { label: '', separator: true, run: () => {} },
          { label: t('notes.rename'), shortcut: 'F2', run: () => onEdit({ kind: 'rename', path: row.path }) },
          moveItems('folder', row.path),
          { label: '', separator: true, run: () => {} },
          { label: t('notes.delete'), run: () => onDeleteFolder(row.path) },
        ]
      : row.kind === 'note'
        ? [
            { label: t('notes.openNote'), run: () => onOpenNote(row.path) },
            ...(onNoteAction
              ? [
                  { label: t('notes.rename'), shortcut: 'F2', run: () => onNoteAction('rename', row.path) },
                  { label: t('notes.duplicate'), run: () => onNoteAction('duplicate', row.path) },
                  moveItems('note', row.path),
                  { label: '', separator: true, run: () => {} },
                  { label: t('notes.copyLink'), run: () => onNoteAction('copyLink', row.path) },
                  { label: t('notes.copyText'), run: () => onNoteAction('copyText', row.path) },
                ]
              : [moveItems('note', row.path)]),
            ...(onAskAi ? [askItems((q) => onAskAi('note', row.path, q), false)] : []),
            ...(onNoteAction ? [{ label: '', separator: true, run: () => {} }, { label: t('notes.delete'), icon: 'trash' as const, run: () => onNoteAction('delete', row.path) }] : []),
          ]
        : onAskAi
          ? [askItems((q) => onAskAi('file', row.path, q), false)]
          : []
  const openMenu = (row: TreeRow, x: number, y: number) => {
    const items = itemsFor(row)
    if (items.length) setMenu({ x, y, items })
  }

  /** What a drag over `folder` would do; null when nothing may be dropped there. */
  const target = (folder: string) => (drag && canMove(drag.kind, drag.path, folder) ? folder : null)
  const dropProps = (folder: string) => ({
    onDragOver: (e: React.DragEvent) => {
      if (target(folder) === null) return
      e.preventDefault()
      e.stopPropagation()
      e.dataTransfer.dropEffect = 'move'
      if (over !== folder) setOver(folder)
    },
    onDrop: (e: React.DragEvent) => {
      const to = target(folder)
      if (to === null || !drag) return
      e.preventDefault()
      e.stopPropagation()
      onMove(drag.kind, drag.path, to)
      setDrag(null)
      setOver(null)
    },
  })
  const dragProps = (kind: 'note' | 'folder', path: string) => ({
    draggable: true,
    onDragStart: (e: React.DragEvent) => {
      e.dataTransfer.setData('text/plain', path)
      e.dataTransfer.effectAllowed = 'move'
      setDrag({ kind, path })
    },
    onDragEnd: () => {
      setDrag(null)
      setOver(null)
    },
  })

  const nameInput = (what: FolderEdit, value: string, depth: number) => (
    <li key="edit" role="none" className="tree-edit" style={{ paddingLeft: 6 + depth * INDENT + 16 }}>
      <input
        autoFocus
        aria-label={t(what.kind === 'new' ? 'notes.folder.nameNew' : 'notes.folder.nameRename')}
        defaultValue={value}
        onFocus={(e) => e.target.select()}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
          if (e.key === 'Escape') {
            // Leaving without a name: nothing is made or renamed.
            ;(e.target as HTMLInputElement).value = ''
            ;(e.target as HTMLInputElement).blur()
          }
        }}
        onBlur={(e) => {
          const name = e.target.value.trim()
          onEdit(null)
          if (name && (what.kind === 'new' || name !== value)) onNamed(what, name)
        }}
      />
    </li>
  )

  const rows = visibleRows(tree, closed)
  const out: React.ReactNode[] = []
  if (edit?.kind === 'new' && edit.parent === '') out.push(nameInput(edit, t('notes.folder.untitled'), 0))
  for (const row of rows) {
    const pad = 6 + row.depth * INDENT
    if (row.kind === 'folder') {
      if (edit?.kind === 'rename' && edit.path === row.path) {
        out.push(nameInput(edit, row.name, row.depth))
      } else {
        out.push(
          <li key={`f:${row.path}`} role="none" className={`tree-line ${over === row.path ? 'drop' : ''}`} {...dropProps(row.path)}>
            <button
              className="tree-row folder"
              role="treeitem"
              aria-expanded={row.open}
              aria-level={row.depth + 1}
              style={{ paddingLeft: pad }}
              title={row.path}
              onClick={() => onToggle(row.path, !row.open)}
              onContextMenu={(e) => (e.preventDefault(), openMenu(row, e.clientX, e.clientY))}
              onKeyDown={(e) => {
                if (e.key === 'F2') onEdit({ kind: 'rename', path: row.path })
              }}
              {...dragProps('folder', row.path)}
            >
              <svg className={`chevron ${row.open ? 'open' : ''}`} width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                <path d="M4 2.5 8 6 4 9.5" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span className="tree-name">{row.name}</span>
              <span className="tree-count" title={`${row.count} ${t(row.count === 1 ? 'notes.entry' : 'notes.entries')}`}>
                {row.count}
              </span>
            </button>
            <button
              className="tree-more"
              aria-label={`${t('notes.folder.actions')}: ${row.path}`}
              title={t('notes.folder.actions')}
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect()
                openMenu(row, r.left, r.bottom + 2)
              }}
            >
              ⋯
            </button>
          </li>,
        )
      }
      if (row.open && edit?.kind === 'new' && edit.parent === row.path) out.push(nameInput(edit, t('notes.folder.untitled'), row.depth + 1))
      continue
    }
    const isNote = row.kind === 'note'
    out.push(
      <li key={`${row.kind}:${row.path}`} role="none" className="tree-line" {...dropProps(parentOf(row.path))}>
        <button
          className={`tree-row ${isNote ? '' : 'file'} ${row.path === active ? 'active' : ''}`}
          role="treeitem"
          aria-level={row.depth + 1}
          aria-selected={row.path === active}
          style={{ paddingLeft: pad + 16 }}
          title={row.path}
          onClick={() => (isNote ? onOpenNote(row.path) : onOpenFile(row.path))}
          onContextMenu={(e) => (e.preventDefault(), openMenu(row, e.clientX, e.clientY))}
          onKeyDown={(e) => {
            if (e.key === 'F2' && isNote) onNoteAction?.('rename', row.path)
          }}
          {...(isNote ? dragProps('note', row.path) : {})}
        >
          <span className="tree-name">{row.name}</span>
          {row.kind === 'file' && <span className="tree-kind">{t(`notes.file.${row.fileKind}` as Parameters<typeof t>[0])}</span>}
        </button>
      </li>,
    )
  }

  return (
    <>
      <ul className={`notes-tree ${over === '' ? 'drop-root' : ''}`} role="tree" aria-label={t('notes.listMode.tree')} {...dropProps('')}>
        {out}
        {empty && !edit && <li className="muted small notes-empty">{t('notes.emptyFolder')}</li>}
      </ul>
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={() => setMenu(null)} />}
    </>
  )
}
