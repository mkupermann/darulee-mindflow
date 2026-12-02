/** One entry of the menu bar: an action of the app, a native item, or a line. */
export type Entry = { action: string; accelerator?: string; text?: string } | { native: NativeItem } | 'line'
type NativeItem = 'Cut' | 'Copy' | 'Paste' | 'SelectAll' | 'CloseWindow' | 'Minimize' | 'Maximize' | 'Fullscreen' | 'Quit' | 'Hide' | 'HideOthers' | 'ShowAll' | 'Services'

/**
 * The menu bar. Every entry runs the same action as the toolbar, the context
 * menu and the command palette, so nothing exists in the menu alone.
 *
 * Shortcuts are given only to actions that are safe while typing in a text
 * field (Save, Find, …). Cut, Copy, Paste and Select All are the system's own
 * items, so they keep working in every text field; on the map the app's own
 * key handling takes them first.
 */
export const MENUS: [title: string, entries: Entry[]][] = [
  [
    'menu.file',
    [
      { action: 'new', accelerator: 'CmdOrCtrl+N' },
      { action: 'open', accelerator: 'CmdOrCtrl+O' },
      // Recently opened files; only those that exist are shown.
      { action: 'recent-0' },
      { action: 'recent-1' },
      { action: 'recent-2' },
      { action: 'recent-3' },
      { action: 'recent-4' },
      { action: 'recent-5' },
      { action: 'recent-6' },
      { action: 'recent-7' },
      'line',
      { action: 'save', accelerator: 'CmdOrCtrl+S' },
      { action: 'save-as', accelerator: 'CmdOrCtrl+Shift+S' },
      { action: 'export', accelerator: 'CmdOrCtrl+E' },
      { action: 'export-bundled' },
      'line',
      { action: 'project' },
      { action: 'project-open' },
      { action: 'project-unpack' },
      { action: 'project-pack' },
      'line',
      { action: 'notes', accelerator: 'CmdOrCtrl+Shift+N' },
      { action: 'notes-folder' },
      'line',
      { native: 'CloseWindow' },
    ],
  ],
  [
    'menu.editMenu',
    [
      { action: 'undo', accelerator: 'CmdOrCtrl+Z' },
      { action: 'redo', accelerator: 'CmdOrCtrl+Shift+Z' },
      'line',
      { native: 'Cut' },
      { native: 'Copy' },
      { native: 'Paste' },
      { native: 'SelectAll' },
      'line',
      { action: 'cut', text: 'menu.cutTopics' },
      { action: 'copy', text: 'menu.copyTopics' },
      { action: 'paste', text: 'menu.pasteTopics' },
      { action: 'duplicate' },
      { action: 'delete' },
      'line',
      { action: 'search', accelerator: 'CmdOrCtrl+F' },
      { action: 'palette', accelerator: 'CmdOrCtrl+K' },
    ],
  ],
  [
    'menu.insert',
    [
      { action: 'child' },
      { action: 'sibling' },
      { action: 'quick', accelerator: 'CmdOrCtrl+Shift+K' },
      'line',
      { action: 'table' },
      { action: 'elements' },
      { action: 'frame' },
      { action: 'connect' },
      'line',
      { action: 'note' },
      { action: 'attach' },
      { action: 'link' },
      { action: 'task' },
      { action: 'owners' },
      'line',
      { action: 'rec-audio' },
      { action: 'rec-video' },
      { action: 'rec-screen' },
    ],
  ],
  [
    'menu.view',
    [
      { action: 'outline', accelerator: 'CmdOrCtrl+Shift+O' },
      { action: 'sidebar', accelerator: 'CmdOrCtrl+\\' },
      { action: 'minimap', accelerator: 'CmdOrCtrl+Shift+M', text: 'minimap.label' },
      { action: 'present', accelerator: 'CmdOrCtrl+Shift+P' },
      'line',
      { action: 'zoom-in', accelerator: 'CmdOrCtrl+Plus' },
      { action: 'zoom-out', accelerator: 'CmdOrCtrl+-' },
      { action: 'zoom100', accelerator: 'CmdOrCtrl+0' },
      { action: 'fit' },
      'line',
      { action: 'appearance-system' },
      { action: 'appearance-light' },
      { action: 'appearance-dark' },
      'line',
      { action: 'language-system' },
      { action: 'language-de' },
      { action: 'language-en' },
      'line',
      { native: 'Fullscreen' },
    ],
  ],
  [
    'menu.sheet',
    [
      { action: 'sheet' },
      { action: 'sheet-bpmn' },
      { action: 'sheet-archimate' },
      'line',
      { action: 'sheet-next', accelerator: 'CmdOrCtrl+Shift+]' },
      { action: 'sheet-prev', accelerator: 'CmdOrCtrl+Shift+[' },
      'line',
      { action: 'layout-mindmap' },
      { action: 'layout-radial' },
      { action: 'layout-tree_right' },
      { action: 'layout-tree_down' },
      { action: 'layout-org_chart' },
      { action: 'layout-fishbone' },
      { action: 'layout-timeline' },
      { action: 'layout-free' },
    ],
  ],
  ['menu.window', [{ native: 'Minimize' }, { native: 'Maximize' }]],
  ['menu.help', [{ action: 'help' }, { action: 'mcp' }]],
]

/** Ids of all actions the menu bar refers to (for the test that they exist). */
export const MENU_ACTION_IDS = MENUS.flatMap(([, entries]) => entries.flatMap((e) => (typeof e === 'object' && 'action' in e ? [e.action] : [])))
