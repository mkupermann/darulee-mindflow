// Shortcuts are written the macOS way in the code and the language files
// ("⇧⌘K"). Everywhere else they are shown with the names printed on the keys.

/** True on Apple systems, where the symbols are what users know. */
export const isMac: boolean = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(`${navigator.platform ?? ''} ${navigator.userAgent ?? ''}`)

const MODIFIERS: Record<string, string> = { '⌘': 'Ctrl', '⌃': 'Ctrl', '⌥': 'Alt', '⇧': 'Shift' }
const ORDER = ['Ctrl', 'Alt', 'Shift']
const KEYS: Record<string, string> = { '↵': 'Enter', '⌫': 'Backspace', '⇥': 'Tab' }

/**
 * Rewrites every shortcut in a text for the keyboard at hand:
 * "Save (⌘S)" becomes "Save (Ctrl+S)" unless `mac` is set.
 */
export function shortcutLabel(text: string, mac: boolean = isMac): string {
  if (mac) return text
  return (
    text
      // A run of modifiers, an optional "+" that only joins it to a word
      // ("⌘+wheel"), and what follows: the key the modifiers apply to.
      .replace(/([⌘⌃⌥⇧]+)(\+(?=\p{L}))?(?=(.?))/gu, (_all, run: string, _plus, next: string) => {
        const names = ORDER.filter((name) => [...run].some((symbol) => MODIFIERS[symbol] === name))
        // "with ⇧ in steps": a modifier named on its own takes no "+".
        const alone = next === '' || /[\s,.;:)]/.test(next)
        return names.join('+') + (alone ? '' : '+')
      })
      .replace(/[↵⌫⇥]/g, (key) => KEYS[key])
  )
}

/** Ctrl or ⌘ with the wheel (and the touchpad pinch, which arrives the same way) would zoom the whole page. */
export function isPageZoomWheel(e: { ctrlKey: boolean; metaKey: boolean }): boolean {
  return e.ctrlKey || e.metaKey
}

/** The keys with which the web view zooms the whole page. */
export function isPageZoomKey(e: { ctrlKey: boolean; metaKey: boolean; key: string }): boolean {
  return (e.ctrlKey || e.metaKey) && ['+', '=', '-', '_', '0'].includes(e.key)
}

/**
 * Keeps the web view from scaling the interface. Only the canvas zooms; it
 * has its own handlers, which still run.
 */
export function guardPageZoom(target: Pick<Window, 'addEventListener'>, mac: boolean = isMac): void {
  target.addEventListener(
    'wheel',
    (e) => {
      if (isPageZoomWheel(e)) e.preventDefault()
    },
    { capture: true, passive: false },
  )
  // On macOS the web view has no zoom keys of its own, and the menu bar
  // relies on seeing which shortcuts the page left alone.
  if (mac) return
  target.addEventListener('keydown', (e) => {
    if (isPageZoomKey(e)) e.preventDefault()
  })
}
