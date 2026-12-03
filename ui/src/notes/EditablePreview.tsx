// The preview of a note that can be edited where it is read: a click on a
// heading, paragraph or list opens exactly that part as Markdown; boxes of a
// check list tick directly. The Markdown text stays as written, nothing is
// converted back from HTML.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { parseLocated, renderBlock } from '../knowledge/markdownRender'
import type { MessageKey } from '../i18n'
import { replaceLines, toggleCheck } from './editing'

interface Props {
  source: string
  onChange: (text: string) => void
  onLink: (url: string) => void
  t: (key: MessageKey) => string
}

export function EditablePreview({ source, onChange, onLink, t }: Props) {
  /** The part being edited: its first line and how many lines it has now. */
  const [editing, setEditing] = useState<{ from: number; count: number } | null>(null)
  const area = useRef<HTMLTextAreaElement>(null)
  const located = useMemo(() => parseLocated(source), [source])
  const lines = useMemo(() => source.replace(/\r\n?/g, '\n').split('\n'), [source])

  // The edited text grows with what is typed.
  useLayoutEffect(() => {
    const el = area.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight + 2}px`
  })
  useEffect(() => {
    if (editing) area.current?.focus()
  }, [editing?.from]) // eslint-disable-line react-hooks/exhaustive-deps

  const open = (from: number, to: number, caretAtEnd = true) => {
    setEditing({ from, count: to - from })
    requestAnimationFrame(() => {
      const el = area.current
      if (el && caretAtEnd) el.setSelectionRange(el.value.length, el.value.length)
    })
  }
  const edit = (text: string) => {
    if (!editing) return
    const next = replaceLines(source, editing.from, editing.count, text)
    setEditing({ from: editing.from, count: text.split('\n').length })
    onChange(next)
  }
  /** A new paragraph at the end, opened at once. */
  const append = () => {
    const trimmed = source.replace(/\s+$/, '')
    const next = trimmed ? `${trimmed}\n\n` : ''
    const from = next.split('\n').length - 1
    onChange(next)
    setEditing({ from, count: 1 })
  }

  const editor = editing && (
    <textarea
      key={`edit-${editing.from}`}
      ref={area}
      className="md-inline-edit"
      aria-label={t('notes.editPart')}
      value={lines.slice(editing.from, editing.from + editing.count).join('\n')}
      onChange={(e) => edit(e.target.value)}
      onBlur={() => setEditing(null)}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) {
          e.preventDefault()
          setEditing(null)
        }
      }}
    />
  )

  const out = []
  let shown = false
  for (const [i, b] of located.entries()) {
    if (editing && b.from < editing.from + editing.count && b.to > editing.from) {
      // Blocks inside the edited lines are shown as the text being edited.
      if (!shown) out.push(<div key="editing" className="md-block editing">{editor}</div>)
      shown = true
      continue
    }
    if (editing && !shown && b.from >= editing.from + editing.count) {
      out.push(<div key="editing" className="md-block editing">{editor}</div>)
      shown = true
    }
    out.push(
      <div
        key={`${b.from}-${i}`}
        className="md-block"
        title={t('notes.clickToEdit')}
        onClick={(e) => {
          // Links and boxes do their own thing.
          if ((e.target as HTMLElement).closest('a, input')) return
          if (window.getSelection()?.toString()) return
          open(b.from, b.to)
        }}
      >
        {renderBlock(b.block, i, onLink, b.block.kind === 'ul' ? (item) => onChange(toggleCheck(source, b.itemLines[item])) : undefined)}
      </div>,
    )
  }
  if (editing && !shown) out.push(<div key="editing" className="md-block editing">{editor}</div>)

  return (
    <div className="markdown editable">
      {out}
      <button type="button" className="md-append" onClick={append}>
        {located.length ? t('notes.continue') : t('notes.startWriting')}
      </button>
    </div>
  )
}
