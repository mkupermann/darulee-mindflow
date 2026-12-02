import type { TextSpan } from '../generated/TextSpan'
import { cssFont } from './fonts'
import type { MeasureFn } from './text'

/** Base text formatting of a node (from its resolved style). */
export interface BaseText {
  family: string
  size: number
  weight: number
  italic: boolean
  underline: boolean
  strike: boolean
  color: string
}

/** A piece of a line with uniform formatting. */
export interface Run {
  text: string
  weight: number
  italic: boolean
  underline: boolean
  strike: boolean
  color: string
  highlight: string | null
  font: string
  width: number
}

export interface TextLayout {
  lines: { runs: Run[]; width: number }[]
  /** Width of the widest line. */
  width: number
}

interface Piece {
  text: string
  key: string
  run: Omit<Run, 'text' | 'width'>
}

/** Per-character formatting, merging spans over the base style. */
function styledChars(text: string, spans: TextSpan[], base: BaseText): Piece[] {
  const chars = Array.from(text)
  return chars.map((ch, i) => {
    let weight = base.weight
    let italic = base.italic
    let underline = base.underline
    let strike = base.strike
    let color = base.color
    let highlight: string | null = null
    for (const s of spans) {
      if (i < s.start || i >= s.end) continue
      if (s.style.bold != null) weight = s.style.bold ? Math.max(700, base.weight) : Math.min(450, base.weight)
      if (s.style.italic != null) italic = s.style.italic
      if (s.style.underline != null) underline = s.style.underline
      if (s.style.strike != null) strike = s.style.strike
      if (s.style.color != null) color = s.style.color
      if (s.style.highlight != null) highlight = s.style.highlight
    }
    const font = cssFont(base.family, base.size, weight, italic)
    return {
      text: ch,
      key: `${font}|${underline}|${strike}|${color}|${highlight}`,
      run: { weight, italic, underline, strike, color, highlight, font },
    }
  })
}

/** Joins neighbouring characters with equal formatting into runs. */
function toRuns(pieces: Piece[], measure: MeasureFn): Run[] {
  const runs: Run[] = []
  let current: { key: string; text: string; run: Piece['run'] } | null = null
  const flush = () => {
    if (current) runs.push({ ...current.run, text: current.text, width: measure(current.text, current.run.font) })
  }
  for (const p of pieces) {
    if (current && current.key === p.key) current.text += p.text
    else {
      flush()
      current = { key: p.key, text: p.text, run: p.run }
    }
  }
  flush()
  return runs
}

const width = (pieces: Piece[], measure: MeasureFn) =>
  toRuns(pieces, measure).reduce((sum, r) => sum + r.width, 0)

/**
 * Lays out formatted text into lines no wider than `maxWidth`. Breaks at
 * spaces, keeps explicit newlines, breaks overlong words by character.
 */
export function layoutText(text: string, spans: TextSpan[], base: BaseText, maxWidth: number, measure: MeasureFn): TextLayout {
  const all = styledChars(text, spans, base)
  const lines: Piece[][] = []
  let start = 0
  for (let i = 0; i <= all.length; i++) {
    if (i === all.length || all[i].text === '\n') {
      lines.push(...wrapParagraph(all.slice(start, i), maxWidth, measure))
      start = i + 1
    }
  }
  const laid = lines.map((pieces) => {
    const runs = toRuns(pieces, measure)
    return { runs, width: runs.reduce((s, r) => s + r.width, 0) }
  })
  return { lines: laid, width: Math.max(0, ...laid.map((l) => l.width)) }
}

function wrapParagraph(pieces: Piece[], maxWidth: number, measure: MeasureFn): Piece[][] {
  // Words keep their trailing spaces.
  const words: Piece[][] = []
  let word: Piece[] = []
  for (const p of pieces) {
    const isSpace = /\s/.test(p.text)
    if (!isSpace && word.length && /\s/.test(word[word.length - 1].text)) {
      words.push(word)
      word = []
    }
    word.push(p)
  }
  if (word.length) words.push(word)

  const trimEnd = (ps: Piece[]) => {
    let end = ps.length
    while (end > 0 && /\s/.test(ps[end - 1].text)) end--
    return ps.slice(0, end)
  }

  const out: Piece[][] = []
  let line: Piece[] = []
  for (let w of words) {
    if (width(trimEnd([...line, ...w]), measure) <= maxWidth) {
      line.push(...w)
      continue
    }
    if (trimEnd(line).length) {
      out.push(trimEnd(line))
      line = []
    }
    w = w.filter((p, i) => i > 0 || !/\s/.test(p.text))
    if (width(trimEnd(w), measure) <= maxWidth) {
      line = w
      continue
    }
    for (const p of w) {
      if (line.length && width([...line, p], measure) > maxWidth) {
        out.push(line)
        line = []
      }
      line.push(p)
    }
  }
  out.push(trimEnd(line))
  return out
}
