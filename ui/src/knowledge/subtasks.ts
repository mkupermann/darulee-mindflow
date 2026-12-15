// Tasks with their subtasks, for every place that lists tasks: a list sorted
// by anything is put into the order of a tree, and parts of it fold away.

export interface Nested<T> {
  row: T
  /** 0 for a task that stands on its own in this list. */
  depth: number
  /** Subtasks directly below it in this list. */
  kids: number
  /** Keys of the tasks above it, nearest last. */
  above: string[]
}

/**
 * The rows in the order of a tree: each row whose `parent` is in the list
 * comes below it, in the order the list had. A subtask whose task is not in
 * the list (filtered away, say) stands on its own.
 */
export function nest<T extends { key: string; parent: string | null }>(rows: T[]): Nested<T>[] {
  const present = new Set(rows.map((r) => r.key))
  const below = new Map<string, T[]>()
  const tops: T[] = []
  for (const r of rows) {
    if (r.parent && r.parent !== r.key && present.has(r.parent)) below.set(r.parent, [...(below.get(r.parent) ?? []), r])
    else tops.push(r)
  }
  const out: Nested<T>[] = []
  const seen = new Set<string>()
  const walk = (r: T, above: string[]) => {
    // A task named twice, or a circle, is shown once.
    if (seen.has(r.key)) return
    seen.add(r.key)
    const kids = below.get(r.key) ?? []
    out.push({ row: r, depth: above.length, kids: kids.length, above })
    kids.forEach((k) => walk(k, [...above, r.key]))
  }
  tops.forEach((r) => walk(r, []))
  // Whatever a circle kept out still shows.
  rows.forEach((r) => walk(r, []))
  return out
}

/** The rows left when the tasks in `folded` hide what is below them. */
export function shownRows<T>(tree: Nested<T>[], folded: ReadonlySet<string>): Nested<T>[] {
  return folded.size ? tree.filter((r) => !r.above.some((k) => folded.has(k))) : tree
}

/** How many direct subtasks of a task are done; cancelled ones do not count. Null without subtasks. */
export function progressOf<T extends { key: string; parent: string | null }>(all: T[], key: string, status: (row: T) => string): { done: number; total: number } | null {
  const kids = all.filter((r) => r.parent === key && status(r) !== 'cancelled')
  return kids.length ? { done: kids.filter((r) => status(r) === 'done').length, total: kids.length } : null
}

/** The set with `key` put in or taken out. */
export function toggled<K>(set: ReadonlySet<K>, key: K): Set<K> {
  const next = new Set(set)
  if (!next.delete(key)) next.add(key)
  return next
}

/** A set of keys kept between visits under `name`. */
export function loadKeys(name: string): Set<string> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(name) ?? '[]')
    return new Set(Array.isArray(stored) ? stored.filter((k): k is string => typeof k === 'string') : [])
  } catch {
    return new Set()
  }
}

export function saveKeys(name: string, keys: ReadonlySet<string>) {
  try {
    // Old keys of tasks long gone are dropped at a generous limit.
    localStorage.setItem(name, JSON.stringify([...keys].slice(-500)))
  } catch {
    // Without storage the choice lasts for this visit.
  }
}
