import { describe, expect, it } from 'vitest'
import de from './i18n/de.json'
import en from './i18n/en.json'
import { guardPageZoom, isPageZoomKey, isPageZoomWheel, shortcutLabel } from './shortcutLabel'

const CASES: [string, string][] = [
  ['⌘K', 'Ctrl+K'],
  ['⇧⌘Z', 'Ctrl+Shift+Z'],
  ['⌘⇧N', 'Ctrl+Shift+N'],
  ['⌥⌘C', 'Ctrl+Alt+C'],
  ['⌃⇧⇥', 'Ctrl+Shift+Tab'],
  ['⇧1', 'Shift+1'],
  ['⌘↵ or click outside saves', 'Ctrl+Enter or click outside saves'],
  ['Save (⌘S)', 'Save (Ctrl+S)'],
  ['⌘+', 'Ctrl++'],
  ['⌘−', 'Ctrl+−'],
  ['⌘\\', 'Ctrl+\\'],
  ['⌘+ / ⌘− / ⌘0', 'Ctrl++ / Ctrl+− / Ctrl+0'],
  ['⌘+wheel or pinch to zoom', 'Ctrl+wheel or pinch to zoom'],
  ['⇧Tab outdent', 'Shift+Tab outdent'],
  ['⌥⇧↑↓ move', 'Alt+Shift+↑↓ move'],
  ['⌫ on an empty line deletes', 'Backspace on an empty line deletes'],
  ['Suchen … (⌘F)', 'Suchen … (Ctrl+F)'],
  ['(with ⇧ in 15° steps)', '(with Shift in 15° steps)'],
  ['no shortcut here', 'no shortcut here'],
]

describe('shortcutLabel', () => {
  it('names the keys of a PC keyboard', () => {
    for (const [mac, pc] of CASES) expect(shortcutLabel(mac, false)).toBe(pc)
  })

  it('leaves everything as written on a Mac', () => {
    for (const [mac] of CASES) expect(shortcutLabel(mac, true)).toBe(mac)
  })

  it('leaves no Mac symbol in any text of the interface', () => {
    for (const catalog of [de, en]) {
      for (const [key, text] of Object.entries(catalog)) {
        expect(shortcutLabel(text, false), key).not.toMatch(/[⌘⇧⌥⌃↵⌫⇥]/)
      }
    }
  })

  it('never ends a shortcut in a dangling plus', () => {
    for (const catalog of [de, en]) {
      for (const [key, text] of Object.entries(catalog)) {
        expect(shortcutLabel(text, false), key).not.toMatch(/(Ctrl|Alt|Shift)\+([\s,.;:)]|$)/)
      }
    }
  })
})

describe('page zoom guard', () => {
  const none = { ctrlKey: false, metaKey: false }

  it('recognises the wheel with Ctrl or ⌘, which is also how a touchpad pinch arrives', () => {
    expect(isPageZoomWheel({ ctrlKey: true, metaKey: false })).toBe(true)
    expect(isPageZoomWheel({ ctrlKey: false, metaKey: true })).toBe(true)
    expect(isPageZoomWheel(none)).toBe(false)
  })

  it('recognises the zoom keys only together with Ctrl or ⌘', () => {
    for (const key of ['+', '=', '-', '0']) {
      expect(isPageZoomKey({ ctrlKey: true, metaKey: false, key })).toBe(true)
      expect(isPageZoomKey({ ...none, key })).toBe(false)
    }
    expect(isPageZoomKey({ ctrlKey: true, metaKey: false, key: 's' })).toBe(false)
  })

  /** A stand-in for `window` that hands events to the registered listeners. */
  function fakeWindow() {
    const listeners: Record<string, ((e: never) => void)[]> = {}
    const target = { addEventListener: (type: string, fn: (e: never) => void) => void (listeners[type] ??= []).push(fn) }
    const send = (type: string, init: object) => {
      const event = { ...none, key: '', ...init, defaultPrevented: false, preventDefault() { this.defaultPrevented = true } }
      for (const fn of listeners[type] ?? []) fn(event as never)
      return event.defaultPrevented
    }
    return { target: target as unknown as Window, send }
  }

  it('stops the page zoom by wheel everywhere and leaves plain scrolling alone', () => {
    const { target, send } = fakeWindow()
    guardPageZoom(target, false)
    expect(send('wheel', { ctrlKey: true })).toBe(true)
    expect(send('wheel', {})).toBe(false)
  })

  it('stops the page zoom by keys on a PC', () => {
    const { target, send } = fakeWindow()
    guardPageZoom(target, false)
    for (const key of ['=', '+', '-', '0']) expect(send('keydown', { ctrlKey: true, key })).toBe(true)
    expect(send('keydown', { ctrlKey: true, key: 's' })).toBe(false)
    expect(send('keydown', { key: '0' })).toBe(false)
  })

  it('leaves the keys to the menu bar on a Mac', () => {
    const { target, send } = fakeWindow()
    guardPageZoom(target, true)
    expect(send('keydown', { metaKey: true, key: '0' })).toBe(false)
    expect(send('wheel', { metaKey: true })).toBe(true)
  })
})
