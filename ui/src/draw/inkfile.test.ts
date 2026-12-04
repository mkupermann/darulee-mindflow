import { describe, expect, it } from 'vitest'
import type { Stroke } from '../generated/Stroke'
import { inkEmbed, inkNoteOf, inkSvg, padHeight, parseInkSvg, PAD_MIN_HEIGHT } from './inkfile'

const stroke = (id: string, y: number): Stroke => ({
  id,
  tool: 'pen',
  color: '#1a3a8f',
  width: 2.5,
  opacity: 1,
  layer: null,
  origin: { x: 40, y },
  points: [0, 0, 0.5, 30, 4, 0.6, 60, 0, 0.4],
  cut_ends: [false, false], nib: null,
})

describe('handwriting picture', () => {
  it('round-trips the strokes through the SVG', () => {
    const strokes = [stroke('a', 50), stroke('b<&>', 120)]
    const svg = inkSvg(strokes)
    expect(svg.startsWith('<svg')).toBe(true)
    expect(svg.match(/<path /g)?.length).toBe(2)
    expect(parseInkSvg(svg)).toEqual(strokes)
  })

  it('anything else gives no strokes, without throwing', () => {
    expect(parseInkSvg('<svg><path d="M0,0"/></svg>')).toEqual([])
    expect(parseInkSvg('<svg><metadata id="darulee-ink">{kaputt</metadata></svg>')).toEqual([])
    expect(parseInkSvg('<svg><metadata id="darulee-ink">{"version":2,"strokes":[]}</metadata></svg>')).toEqual([])
    expect(parseInkSvg(null)).toEqual([])
  })

  it('the pad grows with the writing and keeps room below', () => {
    expect(padHeight([])).toBe(PAD_MIN_HEIGHT)
    expect(padHeight([stroke('a', 900)])).toBeGreaterThan(900 + 150)
  })

  it('finds the note an embed belongs to', () => {
    expect(inkEmbed('Skizze')).toBe('![[Skizze.ink.svg]]')
    expect(inkNoteOf('![[Skizze.ink.svg]]', 'Projekte/Plan')).toBe('Projekte/Skizze')
    expect(inkNoteOf('![[A/Skizze.ink.svg]]', 'Plan')).toBe('A/Skizze')
    expect(inkNoteOf('![[Bild.png]]', 'Plan')).toBeNull()
    expect(inkNoteOf('Text ![[Skizze.ink.svg]]', 'Plan')).toBeNull()
  })
})
