import { describe, expect, it } from 'vitest'
import type { Layer } from '../generated/Layer'
import type { Stroke } from '../generated/Stroke'
import { activeLayer, added, CONTENT, DRAWING, drawingBelow, editableStrokes, freeName, layerCommands, layerOfStroke, layersOf, patched, shifted, stored, strokesByLayer, visibleStrokes } from './layers'

const layer = (id: string, content = false, over: Partial<Layer> = {}): Layer => ({ id, name: id, visible: true, locked: false, opacity: 1, content, ...over })
const stroke = (id: string, on: string | null): Stroke => ({ id, tool: 'pen', color: '#000000', width: 2, opacity: 1, layer: on, origin: { x: 0, y: 0 }, points: [0, 0, 0.5], cut_ends: [false, false], nib: null })
const names = { content: 'Inhalt', drawing: 'Zeichnung' }

describe('layers', () => {
  it('a sheet without stored layers has the content below and one drawing layer above', () => {
    const layers = layersOf({ layers: [] }, names)
    expect(layers.map((l) => [l.id, l.name, l.content])).toEqual([
      [CONTENT, 'Inhalt', true],
      [DRAWING, 'Zeichnung', false],
    ])
    const sheet = { layers: [], strokes: [stroke('a', null), stroke('b', null)] }
    expect(strokesByLayer(sheet).get(DRAWING)?.map((s) => s.id)).toEqual(['a', 'b'])
    expect(visibleStrokes(sheet)).toHaveLength(2)
    expect(activeLayer(layers, null)?.id).toBe(DRAWING)
  })

  it('strokes are drawn on their layer; without one they fall to the lowest drawing layer', () => {
    const layers = [layer('sketch'), layer('content', true), layer('notes')]
    expect(layerOfStroke(stroke('a', 'notes'), layers)).toBe('notes')
    expect(layerOfStroke(stroke('a', null), layers)).toBe('sketch')
    expect(layerOfStroke(stroke('a', 'gone'), layers)).toBe('sketch')
    expect(layerOfStroke(stroke('a', 'content'), layers)).toBe('sketch')
    expect(layerOfStroke(stroke('a', null), [layer('content', true)])).toBeNull()
  })

  it('hidden layers are not drawn, locked ones not edited', () => {
    const sheet = { layers: [layer('content', true), layer('a', false, { visible: false }), layer('b', false, { locked: true }), layer('c')], strokes: [stroke('1', 'a'), stroke('2', 'b'), stroke('3', 'c')] }
    expect(visibleStrokes(sheet).map((s) => s.id)).toEqual(['2', '3'])
    expect(editableStrokes(sheet).map((s) => s.id)).toEqual(['3'])
  })

  it('new strokes go to the wanted layer, else to the topmost drawing layer', () => {
    const layers = [layer('a'), layer('content', true), layer('b')]
    expect(activeLayer(layers, 'a')?.id).toBe('a')
    expect(activeLayer(layers, 'content')?.id).toBe('b')
    expect(activeLayer(layers, 'gone')?.id).toBe('b')
    expect(activeLayer([layer('content', true)], null)).toBeNull()
  })

  it('storing the implied layers gives them ids and names every stroke its layer', () => {
    let n = 0
    const s = stored({ layers: [], strokes: [stroke('a', null), stroke('b', null)] }, names, () => `id${++n}`)
    expect(s.layers.map((l) => [l.id, l.name, l.content])).toEqual([
      ['id1', 'Inhalt', true],
      ['id2', 'Zeichnung', false],
    ])
    expect(s.moves).toEqual([
      { stroke: 'a', layer: 'id2' },
      { stroke: 'b', layer: 'id2' },
    ])
    expect(s.ids.get(DRAWING)).toBe('id2')
    // Stored layers stay; only strokes without a valid layer are told theirs.
    const again = stored({ layers: s.layers, strokes: [stroke('a', 'id2'), stroke('c', null)] }, names, () => 'x')
    expect(again.layers).toBe(s.layers)
    expect(again.moves).toEqual([{ stroke: 'c', layer: 'id2' }])
  })

  it('changes of the list', () => {
    const layers = [layer('content', true), layer('a'), layer('b')]
    expect(patched(layers, 'a', { opacity: 0.4, visible: false })[1]).toMatchObject({ id: 'a', opacity: 0.4, visible: false })
    expect(shifted(layers, 'a', 1).map((l) => l.id)).toEqual(['content', 'b', 'a'])
    expect(shifted(layers, 'a', -1).map((l) => l.id)).toEqual(['a', 'content', 'b'])
    expect(shifted(layers, 'b', 1)).toBe(layers)
    expect(added(layers, layer('new'), 'a').map((l) => l.id)).toEqual(['content', 'a', 'new', 'b'])
    expect(added(layers, layer('new'), null).map((l) => l.id)).toEqual(['content', 'a', 'b', 'new'])
    expect(drawingBelow(layers, 'b')?.id).toBe('a')
    expect(drawingBelow(layers, 'a')).toBeNull()
    expect(drawingBelow([layer('x'), layer('content', true), layer('y')], 'y')?.id).toBe('x')
    expect(freeName([layer('content', true), { ...layer('a'), name: 'Ebene 2' }], 'Ebene')).toBe('Ebene 3')
  })

  it('a change is one command, a batch when strokes move as well', () => {
    const layers = [layer('content', true), layer('a')]
    expect(layerCommands({ id: 's' }, layers, [])).toEqual({ type: 'set_layers', sheet: 's', layers })
    const batch = layerCommands({ id: 's' }, layers, [{ stroke: '1', layer: 'a' }])
    expect(batch.type).toBe('batch')
    expect(batch.type === 'batch' && batch.commands.map((c) => c.type)).toEqual(['set_layers', 'set_stroke_layers'])
  })
})
