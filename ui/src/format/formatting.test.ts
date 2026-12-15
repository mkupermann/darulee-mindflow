import { describe, expect, it } from 'vitest'
import type { Sheet } from '../generated/Sheet'
import { copyFormat, MIXED, pasteFormat, patchStyle, shared, targetsFor, toggleSpanPatch } from './formatting'

const node = (id: string, style = {}, template: string | null = null) => ({
  id,
  parent: null,
  children: [],
  text: id,
  position: { x: 0, y: 0 },
  collapsed: false, pinned: false, kind: null, size: null, note_ref: null, ink: [], page: null, note_ink: [], study: false, cards: [], reviews: {},
  task: null,
  column_status: null,
  people: [], owners: [],
  links: [],
  attachments: [],
  spans: [], note: '', table: null, tags: [], properties: [],
  template,
  style,
})

const sheet: Sheet = {
  id: 's',
  name: 'S',
  kind: 'mindmap',
  roots: ['a', 'b'],
  nodes: { a: node('a', { italic: true, font_size: 20 }, 'builtin:star:filled'), b: node('b') },
  edges: { e: { id: 'e', source: 'a', target: 'b', label: '', source_anchor: null, target_anchor: null, kind: null, template: null, style: {} } },
  style: {},
  layout: 'free',
  frames: {}, strokes: [], layers: [],
}

describe('format targets', () => {
  it('prefers nodes, then edges, then the sheet', () => {
    expect(targetsFor(sheet, ['a'], ['e']).map((t) => t.type)).toEqual(['node'])
    expect(targetsFor(sheet, [], ['e']).map((t) => t.type)).toEqual(['edge'])
    expect(targetsFor(sheet, [], [])).toEqual([{ type: 'sheet', sheet: 's' }])
  })
})

describe('mixed values', () => {
  it('reports shared values and mixtures', () => {
    expect(shared([{ font_size: 14 }, { font_size: 14 }], 'font_size')).toBe(14)
    expect(shared([{ font_size: 14 }, { font_size: 16 }], 'font_size')).toBe(MIXED)
    expect(shared([{ fill: { type: 'none' } }, { fill: { type: 'none' } }], 'fill')).toEqual({ type: 'none' })
    expect(shared([], 'font_size')).toBeUndefined()
  })
})

describe('style patches', () => {
  const targets = targetsFor(sheet, ['a', 'b'], [])

  it('change one property on every target and keep the rest', () => {
    const cmd = patchStyle(sheet, targets, { text_color: '#ff0000ff' })
    expect(cmd).toEqual({
      type: 'batch',
      commands: [
        { type: 'set_style', target: targets[0], style: { italic: true, font_size: 20, text_color: '#ff0000ff' } },
        { type: 'set_style', target: targets[1], style: { text_color: '#ff0000ff' } },
      ],
    })
  })

  it('clear a property back to the inherited value with undefined', () => {
    const cmd = patchStyle(sheet, [targets[0]], { italic: undefined })
    expect(cmd).toEqual({ type: 'set_style', target: targets[0], style: { font_size: 20 } })
  })
})

describe('copy and paste format', () => {
  it('copies override and template and pastes onto the same kind only', () => {
    const fmt = copyFormat(sheet, targetsFor(sheet, ['a'], [])[0])
    expect(fmt).toEqual({ kind: 'node', style: { italic: true, font_size: 20 }, template: 'builtin:star:filled' })
    const cmd = pasteFormat(targetsFor(sheet, ['b'], []), fmt)
    expect(cmd).toEqual({
      type: 'batch',
      commands: [
        { type: 'set_template', target: { type: 'node', sheet: 's', node: 'b' }, template: 'builtin:star:filled' },
        { type: 'set_style', target: { type: 'node', sheet: 's', node: 'b' }, style: { italic: true, font_size: 20 } },
      ],
    })
    expect(pasteFormat(targetsFor(sheet, [], ['e']), fmt)).toBeNull()
  })
})

describe('text range toggles', () => {
  it('switch on unless the whole range already has the property', () => {
    const spans = [{ start: 2, end: 5, style: { bold: true } }]
    expect(toggleSpanPatch(spans, 2, 5, 'bold', false)).toEqual({ bold: false })
    expect(toggleSpanPatch(spans, 1, 5, 'bold', false)).toEqual({ bold: true })
    // The topic's own style counts as the starting point.
    expect(toggleSpanPatch([], 0, 3, 'bold', true)).toEqual({ bold: false })
  })
})
