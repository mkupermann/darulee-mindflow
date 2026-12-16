import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { newId } from '../api'
import type { Command } from '../generated/Command'
import type { Sheet } from '../generated/Sheet'
import { t } from '../i18n'
import { indent, moveAmongSiblings, outdent, outlineRows } from '../ops'
import { today } from './query'
import { setStatus } from './tasks'
import { initials, personColor, type KnowledgeCtx } from './context'

/** The engine sizes a text field to its lines by itself (`field-sizing: content`, see the style sheet). */
const SIZES_ITSELF = typeof CSS !== 'undefined' && CSS.supports('field-sizing', 'content')

/**
 * Gives each field the height of its lines, for engines that do not. All
 * heights are read before any is written, so the page is laid out once.
 */
function fitFields(fields: Iterable<HTMLTextAreaElement>) {
  const list = [...fields]
  for (const el of list) el.style.height = 'auto'
  const heights = list.map((el) => el.scrollHeight)
  list.forEach((el, i) => (el.style.height = `${heights[i]}px`))
}

interface Props {
  ctx: KnowledgeCtx
  selected: string | null
  onSelect: (id: string) => void
  /** Ids to fade or hide, from the search filter. */
  filter: { mode: 'dim' | 'hide'; matches: Set<string>; keep: Set<string> } | null
}

/** Position for a topic created in the outline; automatic layouts move it anyway. */
function positionNear(sheet: Sheet, parent: string | null, after: string | null) {
  const ref = (after && sheet.nodes[after]) || (parent && sheet.nodes[parent])
  if (!ref) return { x: 0, y: 0 }
  return after ? { x: ref.position.x, y: ref.position.y + 44 } : { x: ref.position.x + 220, y: ref.position.y }
}

/**
 * The sheet as an indented list. It edits the same document with the same
 * commands as the canvas, so both views always agree.
 */
export function Outline({ ctx, selected, onSelect, filter }: Props) {
  const { sheet, doc, exec } = ctx
  const rows = outlineRows(sheet).filter((r) => !(filter?.mode === 'hide' && !filter.keep.has(r.id)))
  // Opening the outline puts the caret into the selected topic (or the first row).
  const [focus, setFocus] = useState<string | null>(selected ?? rows[0]?.id ?? null)
  const refs = useRef(new Map<string, HTMLTextAreaElement>())
  // Characters typed while the core creates a new row; they belong to that row.
  const pending = useRef<{ id: string; typed: string } | null>(null)

  // A long text takes as many lines as it needs. Older engines need a hand:
  // after every drawing, and when the width changes.
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!SIZES_ITSELF) fitFields(refs.current.values())
  })
  useEffect(() => {
    if (SIZES_ITSELF || !box.current) return
    const watch = new ResizeObserver(() => fitFields(refs.current.values()))
    watch.observe(box.current)
    return () => watch.disconnect()
  }, [])

  // Rows are re-created when their stored text changes (so undo shows up);
  // after every document change, put the caret back where the user works.
  useEffect(() => {
    if (!focus) return
    const el = refs.current.get(focus)
    const active = document.activeElement
    const elsewhere = active && active !== document.body && !active.closest('.outline')
    if (el && pending.current?.id === focus) {
      el.value = pending.current.typed + el.value
      pending.current = null
    }
    if (el && active !== el && !elsewhere) {
      el.focus()
      el.setSelectionRange(el.value.length, el.value.length)
    }
  }, [focus, sheet])

  const run = async (command: Command | null, then?: string) => {
    if (!command) return
    await exec(command)
    if (then) setFocus(then)
  }

  const commitText = (id: string, value: string) => {
    if (sheet.nodes[id] && sheet.nodes[id].text !== value) exec({ type: 'set_node_text', sheet: sheet.id, node: id, text: value })
  }

  const addAfter = (id: string) => {
    const node = sheet.nodes[id]
    const parent = node.parent
    const siblings = parent ? sheet.nodes[parent].children : sheet.roots
    const fresh = newId()
    // A root gets a child instead of a second root.
    const command: Command = parent
      ? { type: 'add_node', sheet: sheet.id, node: fresh, parent, index: siblings.indexOf(id) + 1, text: '', position: positionNear(sheet, parent, id) }
      : { type: 'add_node', sheet: sheet.id, node: fresh, parent: id, index: 0, text: '', position: positionNear(sheet, id, null) }
    pending.current = { id: fresh, typed: '' }
    Promise.resolve(exec(command)).then((done) => {
      if (done) setFocus(fresh)
      else pending.current = null
    })
  }

  const removeEmpty = (id: string, index: number) => {
    const prev = rows[index - 1]?.id ?? null
    run({ type: 'remove_node', sheet: sheet.id, node: id }, prev ?? undefined)
  }

  return (
    <div ref={box} className="outline" role="tree" aria-label={t('outline.title')}>
      {rows.map(({ id, depth }, i) => {
        const node = sheet.nodes[id]
        const dim = filter?.mode === 'dim' && !filter.matches.has(id)
        return (
          <div
            key={id}
            role="treeitem"
            aria-level={depth + 1}
            aria-expanded={node.children.length ? !node.collapsed : undefined}
            aria-selected={selected === id}
            className={`outline-row ${selected === id ? 'selected' : ''} ${dim ? 'dim' : ''}`}
            style={{ paddingLeft: 12 + depth * 22 }}
          >
            <button
              className="twisty"
              tabIndex={-1}
              aria-label={node.collapsed ? t('outline.expand') : t('outline.collapse')}
              disabled={!node.children.length}
              onClick={() => exec({ type: 'set_collapsed', sheet: sheet.id, node: id, collapsed: !node.collapsed })}
            >
              {node.children.length ? (node.collapsed ? '▸' : '▾') : '•'}
            </button>
            {node.task && (
              <input
                type="checkbox"
                aria-label={t('tasks.done')}
                checked={node.task.status === 'done'}
                onChange={(e) => {
                  const command = setStatus(sheet, id, e.target.checked ? 'done' : 'open', today())
                  if (command) exec(command)
                }}
              />
            )}
            <textarea
              ref={(el) => {
                if (el) refs.current.set(id, el)
                else refs.current.delete(id)
              }}
              rows={1}
              className={depth === 0 ? 'root' : undefined}
              defaultValue={node.text}
              key={node.text}
              aria-label={node.text || t('app.untitled')}
              onFocus={() => {
                setFocus(id)
                onSelect(id)
              }}
              onInput={(e) => !SIZES_ITSELF && fitFields([e.currentTarget])}
              onBlur={(e) => commitText(id, e.target.value)}
              onKeyDown={(e) => {
                const el = e.currentTarget
                if (e.nativeEvent.isComposing) return
                if (pending.current && e.key.length === 1 && !e.metaKey && !e.ctrlKey) {
                  e.preventDefault()
                  pending.current.typed += e.key
                  return
                }
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  commitText(id, el.value)
                  addAfter(id)
                } else if (e.key === 'Tab') {
                  e.preventDefault()
                  commitText(id, el.value)
                  run(e.shiftKey ? outdent(sheet, id) : indent(sheet, id), id)
                } else if (e.key === 'Backspace' && el.value === '' && node.children.length === 0 && node.parent) {
                  e.preventDefault()
                  removeEmpty(id, i)
                } else if (e.altKey && e.shiftKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
                  e.preventDefault()
                  commitText(id, el.value)
                  run(moveAmongSiblings(sheet, id, e.key === 'ArrowUp' ? -1 : 1), id)
                } else if (e.key === 'ArrowUp' && el.selectionStart === 0) {
                  e.preventDefault()
                  if (rows[i - 1]) setFocus(rows[i - 1].id)
                } else if (e.key === 'ArrowDown' && el.selectionEnd === el.value.length) {
                  e.preventDefault()
                  if (rows[i + 1]) setFocus(rows[i + 1].id)
                }
              }}
            />
            {node.table && (
              <span className="muted small" title={t('table.title')}>
                ▦ {node.table.rows.length} × {node.table.rows[0]?.length ?? 0}
              </span>
            )}
            {node.tags.length > 0 && (
              <span className="outline-tags">
                {node.tags.map((x) => (
                  <span key={x}>#{x}</span>
                ))}
              </span>
            )}
            {node.task?.due && <time className="muted small">{new Date(node.task.due + 'T00:00').toLocaleDateString()}</time>}
            <span className="avatars">
              {[...new Set([...node.owners, ...node.people, ...(node.task?.assignees ?? [])])].map((pid) => {
                const p = doc.people[pid]
                return p ? (
                  <i key={pid} title={p.name} style={{ background: personColor(p.id, p.color) }}>
                    {initials(p.name)}
                  </i>
                ) : null
              })}
            </span>
          </div>
        )
      })}
      <p className="muted small outline-hint">{t('outline.hint')}</p>
    </div>
  )
}
