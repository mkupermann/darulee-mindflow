import { useEffect, useRef, useState } from 'react'
import { Icon } from '../canvas/Icons'
import type { IconName } from '../canvas/iconPaths'
import { t } from '../i18n'
import { shortcutLabel } from '../shortcutLabel'
import { filterActions, type Action } from './palette'

/** ⌘K: every action, found by typing. */
export function CommandPalette({ actions, onClose }: { actions: Action[]; onClose: () => void }) {
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const list = useRef<HTMLUListElement>(null)
  const shown = filterActions(actions, query)

  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [index])

  const run = (a: Action | undefined) => {
    if (!a) return
    onClose()
    a.run()
  }

  return (
    <div className="palette-backdrop" onPointerDown={onClose}>
      <div className="palette" role="dialog" aria-label={t('palette.title')} onPointerDown={(e) => e.stopPropagation()}>
        <input
          autoFocus
          role="combobox"
          aria-expanded
          aria-controls="palette-list"
          aria-label={t('palette.title')}
          placeholder={t('palette.placeholder')}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setIndex(0)
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setIndex((i) => Math.min(shown.length - 1, i + 1))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setIndex((i) => Math.max(0, i - 1))
            } else if (e.key === 'Enter') {
              e.preventDefault()
              run(shown[index])
            } else if (e.key === 'Escape') {
              onClose()
            }
          }}
        />
        <ul id="palette-list" role="listbox" ref={list}>
          {shown.map((a, i) => (
            <li key={a.id} role="option" aria-selected={i === index} className={i === index ? 'on' : ''} onPointerEnter={() => setIndex(i)} onClick={() => run(a)}>
              <span>{a.label}</span>
              {a.shortcut && <kbd>{shortcutLabel(a.shortcut)}</kbd>}
            </li>
          ))}
          {!shown.length && <li className="muted">{t('palette.none')}</li>}
        </ul>
      </div>
    </div>
  )
}

export interface MenuItem {
  label: string
  shortcut?: string
  disabled?: boolean
  separator?: boolean
  /** Only meaningful for mind map topics; left out on diagram sheets. */
  topicOnly?: boolean
  icon?: IconName
  /** A group that opens in place (recordings, aligning). */
  children?: MenuItem[]
  run: () => void
}

/** Context menu at a screen position; closes on choice, outside click or Escape. */
export function ContextMenu({ x, y, items, onClose }: { x: number; y: number; items: MenuItem[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [openGroup, setOpenGroup] = useState<number | null>(null)
  // The right click that opened the menu may send its own context-menu event
  // after the release (Windows); that one must not close the menu again.
  const opened = useRef(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
    opened.current = performance.now()
  }, [])
  // Keep the menu on screen, also once a group has opened and made it longer.
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const r = el.getBoundingClientRect()
    if (r.right > window.innerWidth) el.style.left = `${Math.max(4, window.innerWidth - r.width - 4)}px`
    if (r.bottom > window.innerHeight) el.style.top = `${Math.max(4, window.innerHeight - r.height - 4)}px`
  }, [openGroup])
  return (
    <div className="palette-backdrop transparent" onPointerDown={onClose} onContextMenu={(e) => (e.preventDefault(), e.timeStamp - opened.current > 400 && onClose())}>
      <div
        ref={ref}
        className="menu context-menu"
        role="menu"
        style={{ left: x, top: y }}
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onClose()
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            const buttons = [...(ref.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])]
            const i = buttons.indexOf(document.activeElement as HTMLButtonElement)
            buttons[(i + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length]?.focus()
          }
        }}
      >
        {items.map((item, i) => {
          if (item.separator) return <hr key={i} />
          const entry = (x: MenuItem, key: string | number, nested = false) => (
            <button
              key={key}
              role="menuitem"
              className={nested ? 'nested' : undefined}
              disabled={x.disabled}
              onClick={() => {
                onClose()
                x.run()
              }}
            >
              <span className="menu-icon" aria-hidden>
                {x.icon && <Icon name={x.icon} size={15} />}
              </span>
              <span className="menu-label">{x.label}</span>
              {x.shortcut && <kbd>{shortcutLabel(x.shortcut)}</kbd>}
            </button>
          )
          if (!item.children) return entry(item, i)
          return (
            <div key={i} role="group" aria-label={item.label}>
              <button role="menuitem" aria-haspopup="true" aria-expanded={openGroup === i} disabled={item.disabled} onClick={() => setOpenGroup(openGroup === i ? null : i)}>
                <span className="menu-icon" aria-hidden>
                  {item.icon && <Icon name={item.icon} size={15} />}
                </span>
                <span className="menu-label">{item.label}</span>
                <span aria-hidden>{openGroup === i ? '▾' : '▸'}</span>
              </button>
              {openGroup === i && item.children.map((child, j) => entry(child, `${i}-${j}`, true))}
            </div>
          )
        })}
      </div>
    </div>
  )
}
