import type { Command } from '../generated/Command'
import type { ResolvedSheet } from '../generated/ResolvedSheet'
import type { Sheet } from '../generated/Sheet'
import type { SpanStyle } from '../generated/SpanStyle'
import type { Style } from '../generated/Style'
import type { StyleTarget } from '../generated/StyleTarget'
import type { TextSpan } from '../generated/TextSpan'

export type StyleKey = keyof Style

/** The objects the format panel edits: selected nodes, else edges, else frames, else the sheet. */
export function targetsFor(sheet: Sheet, nodes: string[], edges: string[], frames: string[] = []): StyleTarget[] {
  if (nodes.length) return nodes.filter((id) => sheet.nodes[id]).map((node) => ({ type: 'node', sheet: sheet.id, node }))
  if (edges.length) return edges.filter((id) => sheet.edges[id]).map((edge) => ({ type: 'edge', sheet: sheet.id, edge }))
  if (frames.length) return frames.filter((id) => sheet.frames[id]).map((frame) => ({ type: 'frame', sheet: sheet.id, frame }))
  return [{ type: 'sheet', sheet: sheet.id }]
}

export function overrideOf(sheet: Sheet, t: StyleTarget): Style {
  if (t.type === 'node') return sheet.nodes[t.node]?.style ?? {}
  if (t.type === 'edge') return sheet.edges[t.edge]?.style ?? {}
  if (t.type === 'frame') return sheet.frames[t.frame]?.style ?? {}
  return sheet.style
}

export function templateOf(sheet: Sheet, t: StyleTarget): string | null {
  if (t.type === 'node') return sheet.nodes[t.node]?.template ?? null
  if (t.type === 'edge') return sheet.edges[t.edge]?.template ?? null
  return null
}

export function resolvedOf(resolved: ResolvedSheet | undefined, t: StyleTarget): Style | undefined {
  if (!resolved) return undefined
  if (t.type === 'node') return resolved.nodes[t.node]?.style
  if (t.type === 'edge') return resolved.edges[t.edge]
  if (t.type === 'frame') return resolved.frames[t.frame]
  return resolved.sheet
}

/** Value shared by all targets, or `MIXED` if they differ. */
export const MIXED = Symbol('mixed')
export type Shared<T> = T | typeof MIXED | undefined

export function shared<K extends StyleKey>(styles: (Style | undefined)[], key: K): Shared<Style[K]> {
  const present = styles.filter((s): s is Style => !!s)
  if (!present.length) return undefined
  const first = JSON.stringify(present[0][key])
  return present.every((s) => JSON.stringify(s[key]) === first) ? present[0][key] : MIXED
}

/**
 * Sets (or with `undefined`, clears) properties in each target's override.
 * One command for the whole selection, so it is one undo step.
 */
export function patchStyle(sheet: Sheet, targets: StyleTarget[], patch: Partial<Style>): Command {
  const commands: Command[] = targets.map((target) => {
    const style: Style = { ...overrideOf(sheet, target) }
    for (const [k, v] of Object.entries(patch) as [StyleKey, unknown][]) {
      if (v === undefined) delete style[k]
      else (style as Record<string, unknown>)[k] = v
    }
    return { type: 'set_style', target, style }
  })
  return commands.length === 1 ? commands[0] : { type: 'batch', commands }
}

export function resetStyle(targets: StyleTarget[]): Command {
  return { type: 'batch', commands: targets.map((target) => ({ type: 'set_style', target, style: {} }) as Command) }
}

export function setTemplate(targets: StyleTarget[], template: string | null): Command {
  return { type: 'batch', commands: targets.map((target) => ({ type: 'set_template', target, template }) as Command) }
}

/** What "copy format" stores. */
export interface CopiedFormat {
  kind: StyleTarget['type']
  style: Style
  template: string | null
}

export function copyFormat(sheet: Sheet, target: StyleTarget): CopiedFormat {
  return { kind: target.type, style: overrideOf(sheet, target), template: templateOf(sheet, target) }
}

/** Applies a copied format to targets of the same kind. */
export function pasteFormat(targets: StyleTarget[], format: CopiedFormat): Command | null {
  const matching = targets.filter((t) => t.type === format.kind)
  if (!matching.length) return null
  const commands: Command[] = matching.flatMap((target) => {
    const out: Command[] = [{ type: 'set_style', target, style: format.style }]
    if (target.type === 'node' || target.type === 'edge') out.unshift({ type: 'set_template', target, template: format.template })
    return out
  })
  return { type: 'batch', commands }
}

/**
 * Patch for a formatting shortcut on a text range: switches the property off
 * if every character in the range already has it, otherwise on.
 */
export function toggleSpanPatch(spans: TextSpan[], start: number, end: number, key: 'bold' | 'italic' | 'underline' | 'strike', base: boolean): SpanStyle {
  let all = true
  for (let i = start; i < end; i++) {
    let on = base
    for (const s of spans) if (i >= s.start && i < s.end && s.style[key] != null) on = !!s.style[key]
    if (!on) {
      all = false
      break
    }
  }
  return { [key]: !all }
}
