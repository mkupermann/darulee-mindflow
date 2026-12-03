// What changed on a sheet between an earlier state and now.

import type { Sheet } from '../generated/Sheet'

export type Mark = 'added' | 'changed' | 'moved'

export interface SheetDiff {
  /** Topics of the current sheet that are new, have another text or note, or lie elsewhere. */
  marks: Map<string, Mark>
  /** Topics of the earlier sheet that are gone now. */
  removed: string[]
}

/** How far a topic must have moved to count as moved (sheet units). */
const MOVE = 2

export function compareSheets(before: Pick<Sheet, 'nodes'> | null | undefined, now: Pick<Sheet, 'nodes'>): SheetDiff {
  const marks = new Map<string, Mark>()
  const old = before?.nodes ?? {}
  for (const [id, n] of Object.entries(now.nodes)) {
    const o = old[id]
    if (!o) marks.set(id, 'added')
    else if (o.text !== n.text || o.note !== n.note || o.kind !== n.kind || JSON.stringify(o.task) !== JSON.stringify(n.task)) marks.set(id, 'changed')
    else if (Math.hypot(o.position.x - n.position.x, o.position.y - n.position.y) > MOVE || o.parent !== n.parent) marks.set(id, 'moved')
  }
  const removed = Object.keys(old).filter((id) => !(id in now.nodes))
  return { marks, removed }
}

export function countMarks(diff: SheetDiff): Record<Mark | 'removed', number> {
  const out = { added: 0, changed: 0, moved: 0, removed: diff.removed.length }
  for (const m of diff.marks.values()) out[m]++
  return out
}

/** A point of the time machine as the core describes it. */
export type TimePoint = { kind: 'version'; version: number; savedAt: string } | { kind: 'step'; back: number; atMs: number } | { kind: 'now' }

export function timePoints(timeline: { versions: { index: number; saved_at: string }[]; steps: { back: number; at_ms: number }[] }): TimePoint[] {
  return [
    ...timeline.versions.map((v): TimePoint => ({ kind: 'version', version: v.index, savedAt: v.saved_at })),
    ...timeline.steps.map((s): TimePoint => ({ kind: 'step', back: s.back, atMs: s.at_ms })),
    { kind: 'now' },
  ]
}
