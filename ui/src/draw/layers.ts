// Layers of a sheet: one holds the content (topics, lines, frames), the
// others freehand strokes. A sheet that has never had its layers changed
// stores none; it then has the two every sheet starts with.

import type { Command } from '../generated/Command'
import type { Layer } from '../generated/Layer'
import type { Sheet } from '../generated/Sheet'
import type { Stroke } from '../generated/Stroke'

/** Ids of the two layers a sheet has before any are stored. */
export const CONTENT = 'layer:content'
export const DRAWING = 'layer:drawing'

export interface LayerNames {
  content: string
  drawing: string
}

type LayerSheet = Pick<Sheet, 'layers' | 'strokes'>

/** The layers from the bottom up, stored or implied. */
export function layersOf(sheet: Pick<Sheet, 'layers'>, names: LayerNames = { content: '', drawing: '' }): Layer[] {
  if (sheet.layers.length) return sheet.layers
  return [
    { id: CONTENT, name: names.content, visible: true, locked: false, opacity: 1, content: true },
    { id: DRAWING, name: names.drawing, visible: true, locked: false, opacity: 1, content: false },
  ]
}

/** The layer a stroke is drawn on: its own, or the lowest drawing layer when it names none that exists. */
export function layerOfStroke(stroke: Pick<Stroke, 'layer'>, layers: Layer[]): string | null {
  if (stroke.layer && layers.some((l) => l.id === stroke.layer && !l.content)) return stroke.layer
  return layers.find((l) => !l.content)?.id ?? null
}

/** Strokes per layer id, each list in drawing order. */
export function strokesByLayer(sheet: LayerSheet): Map<string, Stroke[]> {
  const layers = layersOf(sheet)
  const out = new Map<string, Stroke[]>()
  for (const s of sheet.strokes) {
    const id = layerOfStroke(s, layers)
    if (!id) continue
    const list = out.get(id)
    if (list) list.push(s)
    else out.set(id, [s])
  }
  return out
}

/** Strokes on layers that are shown. */
export function visibleStrokes(sheet: LayerSheet): Stroke[] {
  if (!sheet.layers.length) return sheet.strokes
  const layers = layersOf(sheet)
  const shown = new Set(layers.filter((l) => l.visible && !l.content).map((l) => l.id))
  return sheet.strokes.filter((s) => shown.has(layerOfStroke(s, layers) ?? ''))
}

/** Strokes that can be picked, moved or erased: on layers that are shown and not locked. */
export function editableStrokes(sheet: LayerSheet): Stroke[] {
  if (!sheet.layers.length) return sheet.strokes
  const layers = layersOf(sheet)
  const open = new Set(layers.filter((l) => l.visible && !l.locked && !l.content).map((l) => l.id))
  return sheet.strokes.filter((s) => open.has(layerOfStroke(s, layers) ?? ''))
}

/** The layer new strokes go to: the wanted one if it is a drawing layer, else the topmost drawing layer. */
export function activeLayer(layers: Layer[], wanted: string | null): Layer | null {
  const drawing = layers.filter((l) => !l.content)
  return drawing.find((l) => l.id === wanted) ?? drawing[drawing.length - 1] ?? null
}

/**
 * The layers as they are stored once the user changes them: the implied
 * ones get real ids, and every stroke is told its layer by name, so that
 * re-ordering layers later cannot move it.
 */
export function stored(sheet: LayerSheet, names: LayerNames, newId: () => string): { layers: Layer[]; moves: { stroke: string; layer: string }[]; ids: Map<string, string> } {
  const ids = new Map<string, string>()
  if (sheet.layers.length) {
    const moves = sheet.strokes.flatMap((s) => {
      const layer = layerOfStroke(s, sheet.layers)
      return layer && layer !== s.layer ? [{ stroke: s.id, layer }] : []
    })
    return { layers: sheet.layers, moves, ids }
  }
  const layers = layersOf(sheet, names).map((l) => {
    const id = newId()
    ids.set(l.id, id)
    return { ...l, id }
  })
  const drawing = layers.find((l) => !l.content)!.id
  return { layers, moves: sheet.strokes.map((s) => ({ stroke: s.id, layer: drawing })), ids }
}

/** A name not yet used: "Layer 2", "Layer 3", … */
export function freeName(layers: Layer[], base: string): string {
  for (let n = layers.length; ; n++) {
    const name = `${base} ${n}`
    if (!layers.some((l) => l.name === name)) return name
  }
}

/** The list with one layer changed. */
export function patched(layers: Layer[], id: string, change: Partial<Omit<Layer, 'id' | 'content'>>): Layer[] {
  return layers.map((l) => (l.id === id ? { ...l, ...change } : l))
}

/** The list with the layer moved one place up (+1) or down (-1); unchanged at the ends. */
export function shifted(layers: Layer[], id: string, by: 1 | -1): Layer[] {
  const i = layers.findIndex((l) => l.id === id)
  const j = i + by
  if (i < 0 || j < 0 || j >= layers.length) return layers
  const out = layers.slice()
  ;[out[i], out[j]] = [out[j], out[i]]
  return out
}

/** The list with a new drawing layer right above `above` (or on top). */
export function added(layers: Layer[], layer: Layer, above: string | null): Layer[] {
  const i = layers.findIndex((l) => l.id === above)
  const out = layers.slice()
  out.splice(i < 0 ? layers.length : i + 1, 0, layer)
  return out
}

/** The drawing layer below `id`, the one a layer is merged into. */
export function drawingBelow(layers: Layer[], id: string): Layer | null {
  const i = layers.findIndex((l) => l.id === id)
  for (let j = i - 1; j >= 0; j--) if (!layers[j].content) return layers[j]
  return null
}

/** The commands for a change of the layers, as one undo step. */
export function layerCommands(sheet: Pick<Sheet, 'id'>, layers: Layer[], moves: { stroke: string; layer: string }[], more: Command[] = []): Command {
  const commands: Command[] = [{ type: 'set_layers', sheet: sheet.id, layers }]
  if (moves.length) commands.push({ type: 'set_stroke_layers', sheet: sheet.id, moves })
  commands.push(...more)
  return commands.length === 1 ? commands[0] : { type: 'batch', commands }
}
