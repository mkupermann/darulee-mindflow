import { describe, expect, it } from 'vitest'
import { MENU_ACTION_IDS, MENUS } from './menuBar'
import de from './i18n/de.json'
import en from './i18n/en.json'
// The source text of the app, to see which actions it defines.
import app from './App.tsx?raw'

describe('menu bar', () => {
  it('refers only to actions the app defines', () => {
    // Actions are listed in App.tsx as `id: 'name'`, some as a family (`id: \`layout-${k}\``).
    const families = [...app.matchAll(/id: `([a-z-]+)\$\{/g)].map((m) => m[1])
    const missing = MENU_ACTION_IDS.filter((id) => !app.includes(`id: '${id}'`) && !families.some((f) => id.startsWith(f)))
    expect(missing).toEqual([])
  })

  it('lists no action twice and has every title in both languages', () => {
    expect(new Set(MENU_ACTION_IDS).size).toBe(MENU_ACTION_IDS.length)
    const keys = [...MENUS.map(([title]) => title), ...MENUS.flatMap(([, entries]) => entries.flatMap((e) => (typeof e === 'object' && 'text' in e && e.text ? [e.text] : [])))]
    for (const key of keys) {
      expect(de).toHaveProperty([key])
      expect(en).toHaveProperty([key])
    }
  })

  it('offers what a File menu is expected to have', () => {
    const file = MENUS.find(([title]) => title === 'menu.file')![1].flatMap((e) => (typeof e === 'object' && 'action' in e ? [e.action] : []))
    expect(file).toEqual(expect.arrayContaining(['new', 'open', 'save', 'save-as', 'export']))
  })
})
