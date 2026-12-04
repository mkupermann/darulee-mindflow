import { describe, expect, it } from 'vitest'
import { currentPen, defaultDraw, parseDraw, withPen } from './pens'
import { PALETTE } from './strokes'

describe('pens', () => {
  it('every tool keeps its own colour and width', () => {
    let s = defaultDraw()
    s = withPen({ ...s, tool: 'marker' }, { color: '#fbbc04', width: 22 }, PALETTE)
    s = withPen({ ...s, tool: 'pen' }, { color: '#1a3a8f' }, PALETTE)
    expect(s.pens.marker.width).toBe(22)
    expect(s.pens.pen.width).toBe(defaultDraw().pens.pen.width)
    expect(currentPen(s)?.tool).toBe('pen')
    expect(currentPen({ ...s, tool: 'eraser' })).toBeNull()
  })

  it('colours from outside the palette are remembered, newest first, at most six', () => {
    let s = defaultDraw()
    for (const c of ['#111111', '#222222', '#333333', '#444444', '#555555', '#666666', '#777777', '#222222']) s = withPen(s, { color: c }, PALETTE)
    expect(s.recent).toEqual(['#222222', '#777777', '#666666', '#555555', '#444444', '#333333'])
    expect(withPen(s, { color: PALETTE[2] }, PALETTE).recent).toEqual(s.recent)
  })

  it('stored settings are taken as far as they are valid', () => {
    const s = parseDraw(JSON.stringify({ tool: 'brush', pens: { brush: { color: '#abcdef', width: 16, opacity: 0.5 }, pen: { color: 'red', width: -3, opacity: 7 } }, recent: ['#123456', 'nope'] }))
    expect(s.tool).toBe('brush')
    expect(s.pens.brush).toEqual({ tool: 'brush', color: '#abcdef', width: 16, opacity: 0.5, nib: null, nibFollows: false })
    expect(s.pens.pen).toEqual(defaultDraw().pens.pen)
    expect(s.recent).toEqual(['#123456'])
    expect(parseDraw('{broken')).toEqual(defaultDraw())
    expect(parseDraw(JSON.stringify({ eraser: { size: 32, whole: true } })).eraser).toEqual({ size: 32, whole: true })
    expect(parseDraw(JSON.stringify({ eraser: { size: 33, whole: 'yes' } })).eraser).toEqual(defaultDraw().eraser)
    expect(parseDraw(JSON.stringify({ tool: 'laser' })).tool).toBe('pen')
  })
})
