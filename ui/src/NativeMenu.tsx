import { useEffect, useRef } from 'react'
import { isTauri } from './api'
import type { Action } from './commands/palette'
import { t } from './i18n'
import { MENUS, type Entry } from './menuBar'

/** Installs the menu bar of the desktop app; renders nothing. */
export function NativeMenu({ actions, onUnavailable, rebuildKey }: { actions: Action[]; onUnavailable: (label: string) => void; rebuildKey?: string }) {
  // The menu is built once; its entries always run the newest actions.
  const latest = useRef({ actions, onUnavailable })
  useEffect(() => {
    latest.current = { actions, onUnavailable }
  })

  useEffect(() => {
    if (!isTauri) return
    // A shortcut the page itself handled must not run a second time through the menu.
    let handledAt = 0
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey) setTimeout(() => e.defaultPrevented && (handledAt = performance.now()), 0)
    }
    window.addEventListener('keydown', onKey, true)

    const run = (id: string) => {
      if (performance.now() - handledAt < 300) return
      const action = latest.current.actions.find((a) => a.id === id)
      if (!action) return
      if (action.disabled) return latest.current.onUnavailable(action.label)
      // In a text field, Undo and Redo mean the text.
      const field = document.activeElement?.matches('input, textarea, [contenteditable]')
      if (field && (id === 'undo' || id === 'redo')) return void document.execCommand(id)
      action.run()
    }

    let cancelled = false
    import('@tauri-apps/api/menu')
      .then(async ({ Menu }) => {
        const label = (id: string) => latest.current.actions.find((a) => a.id === id)?.label
        const entry = (e: Entry) => {
          if (e === 'line') return { item: 'Separator' as const }
          // The system's own items, named in the language of the interface.
          if ('native' in e) return { item: e.native, text: t(`menu.native.${e.native}`) }
          const text = e.text ? t(e.text) : label(e.action)?.replace(/ ✓$/, '')
          return text ? { id: e.action, text, accelerator: e.accelerator, action: run } : null
        }
        const appMenu = {
          text: t('app.title'),
          items: [{ item: { About: null } }, { item: 'Separator' as const }, { item: 'Services' as const }, { item: 'Separator' as const }, { item: 'Hide' as const }, { item: 'HideOthers' as const }, { item: 'ShowAll' as const }, { item: 'Separator' as const }, { item: 'Quit' as const }],
        }
        const menus = MENUS.map(([title, entries]) => ({ text: t(title), items: entries.map(entry).filter((x): x is NonNullable<typeof x> => x !== null) }))
        // The application menu (About, Hide, Quit) exists on macOS only.
        const mac = navigator.userAgent.includes('Mac')
        const menu = await Menu.new({ items: mac ? [appMenu, ...menus] : menus })
        if (!cancelled) await menu.setAsAppMenu()
      })
      // Without a menu bar the app still works: everything is in the toolbar and in ⌘K.
      .catch((error) => console.warn('menu bar not available', error))

    return () => {
      cancelled = true
      window.removeEventListener('keydown', onKey, true)
    }
    // Built anew when the entries themselves change (the list of recent files).
  }, [rebuildKey])

  return null
}
