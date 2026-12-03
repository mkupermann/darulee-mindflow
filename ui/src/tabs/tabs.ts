// The tabs above the canvas: every sheet of the document and the notes the
// user has opened. Sheets always have a tab; note tabs can be closed.

export type Tab = { kind: 'sheet'; id: string; name: string; sheetKind: string } | { kind: 'note'; id: string; name: string }

export const tabKey = (t: Pick<Tab, 'kind' | 'id'>) => `${t.kind}:${t.id}`

export function tabsFor(sheets: { id: string; name: string; kind: string }[], notes: string[]): Tab[] {
  return [...sheets.map((s): Tab => ({ kind: 'sheet', id: s.id, name: s.name, sheetKind: s.kind })), ...notes.map((n): Tab => ({ kind: 'note', id: n, name: n.slice(n.lastIndexOf('/') + 1) }))]
}

/** The tab `step` places after (or before) the active one, wrapping around. */
export function stepTab(tabs: Tab[], active: string | null, step: number): Tab | null {
  if (!tabs.length) return null
  const i = tabs.findIndex((t) => tabKey(t) === active)
  const j = (((i < 0 ? 0 : i + step) % tabs.length) + tabs.length) % tabs.length
  return tabs[j]
}

/** The list of open notes with `name` added at the end (once). */
export const withNote = (notes: string[], name: string) => (notes.includes(name) ? notes : [...notes, name])

/** After closing the active tab: its right neighbour, else the left one. */
export function afterClosing(tabs: Tab[], closed: string): Tab | null {
  const i = tabs.findIndex((t) => tabKey(t) === closed)
  if (i < 0) return null
  return tabs[i + 1] ?? tabs[i - 1] ?? null
}

/** Note tabs stored for a document: valid names only, at most 20. */
export function parseNoteTabs(raw: string | null): string[] {
  try {
    const list = JSON.parse(raw ?? '[]')
    return Array.isArray(list) ? [...new Set(list.filter((n): n is string => typeof n === 'string' && n.trim() !== ''))].slice(0, 20) : []
  } catch {
    return []
  }
}
