import { normalize } from '../knowledge/query'

export interface Action {
  id: string
  label: string
  /** Shown on the right, e.g. "⌘K". */
  shortcut?: string
  /** Extra words that should find this action. */
  keywords?: string
  disabled?: boolean
  run: () => void
}

/**
 * Actions matching `query`: every word must appear in label or keywords
 * (case and accents ignored). Label prefix matches rank first.
 */
export function filterActions(actions: Action[], query: string): Action[] {
  const words = normalize(query).split(/\s+/).filter(Boolean)
  if (!words.length) return actions.filter((a) => !a.disabled)
  const scored = actions
    .filter((a) => !a.disabled)
    .map((a) => {
      const label = normalize(a.label)
      const hay = `${label} ${normalize(a.keywords ?? '')}`
      if (!words.every((w) => hay.includes(w))) return null
      const score = (label.startsWith(words[0]) ? 0 : 1) + (label.includes(words.join(' ')) ? 0 : 1)
      return { a, score }
    })
    .filter((x): x is { a: Action; score: number } => !!x)
  return scored.sort((x, y) => x.score - y.score).map((x) => x.a)
}
