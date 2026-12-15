// The filter bar of a task board: one chip per tag and person found on the
// sheet. A chip is nothing but a term in the search (`#tag`, `@name`), so
// the bar, the search field and the task list always show the same filter.
// Several chips of one kind are alternatives; tags and people both have to fit.

import type { Document } from '../generated/Document'
import type { Sheet } from '../generated/Sheet'
import { normalize, parseQuery, queryTokens, termParts } from '../knowledge/query'

export type ChipKind = 'tag' | 'person'

/** A sheet with at least one column that stands for a task status. */
export const isBoard = (sheet: Sheet): boolean => Object.values(sheet.nodes).some((n) => n.column_status)

/** Tags and people that occur on the sheet, each once, in alphabetical order. */
export function boardChips(doc: Document, sheet: Sheet): { tags: string[]; people: { id: string; name: string }[] } {
  const tags = new Map<string, string>()
  const people = new Set<string>()
  for (const n of Object.values(sheet.nodes)) {
    for (const tag of n.tags) if (!tags.has(normalize(tag))) tags.set(normalize(tag), tag)
    for (const id of [...n.people, ...n.owners, ...(n.task?.assignees ?? [])]) if (doc.people[id]?.name.trim()) people.add(id)
  }
  return {
    tags: [...tags].sort(([a], [b]) => a.localeCompare(b)).map(([, tag]) => tag),
    people: [...people].map((id) => ({ id, name: doc.people[id].name })).sort((a, b) => normalize(a.name).localeCompare(normalize(b.name))),
  }
}

const key = (part: string) => normalize(part.replace(/^"|"$/g, '')).trim()

/** A chip's value as it is written in the search. */
function written(value: string): string {
  const v = value.trim().toLowerCase().replace(/"/g, '')
  return /[\s,]/.test(v) ? `"${v}"` : v
}

/** The chips chosen in a search text, as normalized values. */
export function activeChips(query: string): { tags: string[]; people: string[] } {
  const q = parseQuery(query)
  return { tags: q.tags.flat(), people: q.people.flat() }
}

/** The search text with the chip switched: taken out where it is named, added otherwise. */
export function toggleChip(query: string, kind: ChipKind, value: string): string {
  const sign = kind === 'tag' ? '#' : '@'
  const wanted = key(value)
  const tokens = queryTokens(query)
  const mine = (token: string) => token.startsWith(sign) && token.length > 1
  if (tokens.some((token) => mine(token) && termParts(token).some((p) => key(p) === wanted))) {
    return tokens
      .map((token) => {
        if (!mine(token)) return token
        const rest = termParts(token).filter((p) => key(p) !== wanted)
        return rest.length ? sign + rest.join(',') : ''
      })
      .filter(Boolean)
      .join(' ')
  }
  const first = tokens.findIndex(mine)
  if (first < 0) return [...tokens, sign + written(value)].join(' ')
  return tokens.map((token, i) => (i === first ? `${token},${written(value)}` : token)).join(' ')
}

/** The search text without any tag or person term. */
export const clearChips = (query: string): string =>
  queryTokens(query)
    .filter((token) => !((token.startsWith('#') || token.startsWith('@')) && token.length > 1))
    .join(' ')
