/** Files opened or saved lately, newest first; kept in the browser storage of the app. */
const KEY = 'recentFiles'
const MAX = 8

export function recentFiles(): string[] {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(stored) ? stored.filter((p): p is string => typeof p === 'string' && !!p).slice(0, MAX) : []
  } catch {
    return []
  }
}

/** The list with `path` first (each file once). */
export function withRecent(list: string[], path: string): string[] {
  return [path, ...list.filter((p) => p !== path)].slice(0, MAX)
}

export function storeRecent(list: string[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX)))
  } catch {
    // Without storage the list lasts for this session.
  }
}

/** File name without folder and extension, for menus. */
export const fileLabel = (path: string) => (path.split(/[\\/]/).pop() ?? path).replace(/\.mindmap$/i, '')
