// The filter bar of a task board: one chip per tag and person found on the
// sheet. A chip is nothing but a term in the search (`#tag`, `@name`), so
// the bar, the search field and the task list always show the same filter.
// Several chips of one kind are alternatives; tags and people both have to fit.

import type { Document } from '../generated/Document'
import type { Sheet } from '../generated/Sheet'
import { FIELD_KEYS, normalize, parseQuery, queryTokens, termParts } from '../knowledge/query'

export type ChipKind = 'tag' | 'person' | 'project' | 'subject'

/** A sheet with at least one column that stands for a task status. */
export const isBoard = (sheet: Sheet): boolean => Object.values(sheet.nodes).some((n) => n.column_status)

/** Tags and people that occur on the sheet, each once, in alphabetical order. */
export function boardChips(doc: Document, sheet: Sheet): { tags: string[]; people: { id: string; name: string }[]; projects: string[]; subjects: string[] } {
  const tags = new Map<string, string>()
  const people = new Set<string>()
  const projects = new Map<string, string>()
  const subjects = new Map<string, string>()
  const named = (map: Map<string, string>) => [...map].sort(([a], [b]) => a.localeCompare(b)).map(([, name]) => name)
  for (const n of Object.values(sheet.nodes)) {
    if (n.task?.project && !projects.has(normalize(n.task.project))) projects.set(normalize(n.task.project), n.task.project)
    if (n.task?.subject && !subjects.has(normalize(n.task.subject))) subjects.set(normalize(n.task.subject), n.task.subject)
    for (const tag of n.tags) if (!tags.has(normalize(tag))) tags.set(normalize(tag), tag)
    for (const id of [...n.people, ...n.owners, ...(n.task?.assignees ?? [])]) if (doc.people[id]?.name.trim()) people.add(id)
  }
  return {
    tags: [...tags].sort(([a], [b]) => a.localeCompare(b)).map(([, tag]) => tag),
    people: [...people].map((id) => ({ id, name: doc.people[id].name })).sort((a, b) => normalize(a.name).localeCompare(normalize(b.name))),
    projects: named(projects),
    subjects: named(subjects),
  }
}

const key = (part: string) => normalize(part.replace(/^"|"$/g, '')).trim()

/** A chip's value as it is written in the search. */
function written(value: string): string {
  const v = value.trim().toLowerCase().replace(/"/g, '')
  return /[\s,]/.test(v) ? `"${v}"` : v
}

/** The chips chosen in a search text, as normalized values. */
export function activeChips(query: string): { tags: string[]; people: string[]; projects: string[]; subjects: string[] } {
  const q = parseQuery(query)
  return { tags: q.tags.flat(), people: q.people.flat(), projects: q.projects, subjects: q.subjects }
}

/** The key and value of a `projekt:` or `thema:` term; null for any other token. */
function fieldTerm(token: string): { kind: 'project' | 'subject'; value: string } | null {
  const at = token.indexOf(':')
  if (at < 1) return null
  const word = normalize(token.slice(0, at))
  const kind = (FIELD_KEYS.project as readonly string[]).includes(word) ? 'project' : (FIELD_KEYS.subject as readonly string[]).includes(word) ? 'subject' : null
  const value = key(token.slice(at + 1))
  return kind && value ? { kind, value } : null
}

/** The search text with the chip switched: taken out where it is named, added otherwise. */
export function toggleChip(query: string, kind: ChipKind, value: string, word: string = kind): string {
  const wanted = key(value)
  const tokens = queryTokens(query)
  if (kind === 'project' || kind === 'subject') {
    // One term per project or subject; `word` is how the key is written in the user's language.
    const same = (token: string) => {
      const term = fieldTerm(token)
      return term?.kind === kind && term.value === wanted
    }
    return (tokens.some(same) ? tokens.filter((token) => !same(token)) : [...tokens, `${word}:${written(value)}`]).join(' ')
  }
  const sign = kind === 'tag' ? '#' : '@'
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

/** The search text without any tag, person, project or subject term. */
export const clearChips = (query: string): string =>
  queryTokens(query)
    .filter((token) => !((token.startsWith('#') || token.startsWith('@')) && token.length > 1) && !fieldTerm(token))
    .join(' ')
