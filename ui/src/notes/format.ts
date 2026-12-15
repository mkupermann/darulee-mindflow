// Formatting the Markdown text of a note: what a button of the format bar
// does to the marked text. Everything stays Markdown; a format given twice
// is taken away again where that makes sense.

export type FormatKind =
  | 'bold' | 'italic' | 'strike' | 'mark' | 'code' | 'math'
  | 'h1' | 'h2' | 'h3' | 'text' | 'ul' | 'ol' | 'check' | 'quote'
  | 'codeblock' | 'link' | 'notelink' | 'table' | 'rule'

/** The buttons of the bar in their groups; `label` is what the button shows. */
export const FORMATS: { kind: FormatKind; label: string }[][] = [
  [
    { kind: 'bold', label: 'B' },
    { kind: 'italic', label: 'I' },
    { kind: 'strike', label: 'S' },
    { kind: 'mark', label: 'M' },
    { kind: 'code', label: '</>' },
  ],
  [
    { kind: 'h1', label: 'H1' },
    { kind: 'h2', label: 'H2' },
    { kind: 'h3', label: 'H3' },
    { kind: 'text', label: '¶' },
  ],
  [
    { kind: 'ul', label: '•' },
    { kind: 'ol', label: '1.' },
    { kind: 'check', label: '☑' },
    { kind: 'quote', label: '❝' },
    { kind: 'codeblock', label: '{ }' },
  ],
  [
    { kind: 'link', label: '🔗' },
    { kind: 'notelink', label: '[[ ]]' },
    { kind: 'table', label: '▦' },
    { kind: 'rule', label: '—' },
    { kind: 'math', label: '∑' },
  ],
]

export interface Formatted {
  text: string
  /** What to mark afterwards; equal for a caret. */
  start: number
  end: number
}

/** Words the inserted text needs, in the user's language. */
export interface FormatWords {
  /** "Column", for the head of a new table. */
  column: string
  /** "Text", for the name of a link made from nothing. */
  text: string
}

const WRAP: Partial<Record<FormatKind, string>> = { bold: '**', italic: '*', strike: '~~', mark: '==', code: '`', math: '$' }

/** Whether `mark` stands at `at` (going `dir`), told apart from bold and italic sharing the star. */
function marked(text: string, at: number, dir: -1 | 1, mark: string): boolean {
  const piece = dir < 0 ? text.slice(Math.max(0, at - mark.length), at) : text.slice(at, at + mark.length)
  if (piece !== mark) return false
  if (mark[0] !== '*') return true
  let run = 0
  for (let i = dir < 0 ? at - 1 : at; text[i] === '*'; i += dir) run++
  return mark === '*' ? run % 2 === 1 : run >= 2
}

function wrap(text: string, from: number, to: number, mark: string): Formatted {
  const n = mark.length
  if (from === to) {
    if (marked(text, from, -1, mark) && marked(text, from, 1, mark)) return { text: text.slice(0, from - n) + text.slice(from + n), start: from - n, end: from - n }
    return { text: text.slice(0, from) + mark + mark + text.slice(from), start: from + n, end: from + n }
  }
  // Spaces at the ends stay outside the marks.
  while (from < to && /\s/.test(text[from])) from++
  while (to > from && /\s/.test(text[to - 1])) to--
  if (marked(text, from, -1, mark) && marked(text, to, 1, mark)) return { text: text.slice(0, from - n) + text.slice(from, to) + text.slice(to + n), start: from - n, end: to - n }
  if (to - from > 2 * n && marked(text, from, 1, mark) && marked(text, to, -1, mark)) return { text: text.slice(0, from) + text.slice(from + n, to - n) + text.slice(to), start: from, end: to - 2 * n }
  return { text: text.slice(0, from) + mark + text.slice(from, to) + mark + text.slice(to), start: from + n, end: to + n }
}

/** The lines the marked text touches: where they begin and end in the text. */
function lineRange(text: string, from: number, to: number): [number, number] {
  const start = text.lastIndexOf('\n', from - 1) + 1
  const next = text.indexOf('\n', to)
  return [start, next < 0 ? text.length : next]
}

const LINE = /^(\s*)(#{1,6}\s+|>\s?|(?:[-*+]|\d+[.)])\s+(?:\[.\]\s+)?)?(.*)$/
const HAS: Partial<Record<FormatKind, RegExp>> = { h1: /^#\s+$/, h2: /^##\s+$/, h3: /^###\s+$/, ul: /^[-*+]\s+$/, ol: /^\d+[.)]\s+$/, check: /^[-*+]\s+\[.\]\s+$/, quote: /^>\s?$/ }
const PREFIX: Partial<Record<FormatKind, string>> = { h1: '# ', h2: '## ', h3: '### ', text: '', ul: '- ', check: '- [ ] ', quote: '> ' }

function lines(text: string, from: number, to: number, kind: FormatKind): Formatted {
  const [start, end] = lineRange(text, from, to)
  const parts = text.slice(start, end).split('\n').map((l) => LINE.exec(l)!)
  const filled = parts.filter((p) => p[3].trim() || parts.length === 1)
  // Given again, the format is taken away.
  const off = kind !== 'text' && filled.length > 0 && filled.every((p) => HAS[kind]!.test(p[2] ?? '')) && filled.some((p) => p[3].trim())
  let number = 0
  const made = parts.map((p) => {
    if (!p[3].trim() && parts.length > 1) return p[0]
    const prefix = off ? '' : kind === 'ol' ? `${++number}. ` : PREFIX[kind]!
    return `${p[1]}${prefix}${p[3]}`
  })
  const out = made.join('\n')
  const whole = text.slice(0, start) + out + text.slice(end)
  if (from !== to) return { text: whole, start, end: start + out.length }
  // A caret keeps its place in the words of its line.
  const first = parts[0]
  const inWords = Math.max(0, from - start - first[1].length - (first[2]?.length ?? 0))
  const caret = start + made[0].length - first[3].length + Math.min(inWords, first[3].length)
  return { text: whole, start: caret, end: caret }
}

function codeBlock(text: string, from: number, to: number): Formatted {
  const [start, end] = lineRange(text, from, to)
  const before = text.slice(0, start)
  const after = text.slice(end)
  const fenceAbove = /(^|\n)[ \t]*```[^\n]*\n$/.exec(before)
  const fenceBelow = /^\n[ \t]*```[ \t]*(\n|$)/.exec(after)
  if (fenceAbove && fenceBelow) {
    const head = before.slice(0, fenceAbove.index + fenceAbove[1].length)
    const tail = after.slice(fenceBelow[0].length - fenceBelow[1].length)
    return { text: head + text.slice(start, end) + tail, start: head.length + (from - start), end: head.length + (to - start) }
  }
  return { text: `${before}\`\`\`\n${text.slice(start, end)}\n\`\`\`${after}`, start: from === to ? from + 4 : start + 4, end: from === to ? from + 4 : end + 4 }
}

/** Puts `block` on lines of its own after the line with the caret. Returns where the block begins. */
function ownLines(text: string, at: number, block: string): { text: string; at: number; after: number } {
  const [, end] = lineRange(text, at, at)
  const before = text.slice(0, end).replace(/\n+$/, '')
  const after = text.slice(end).replace(/^\n+/, '')
  const head = before ? `${before}\n\n` : ''
  return { text: head + block + (after ? `\n\n${after}` : ''), at: head.length, after: head.length + block.length + (after ? 2 : 0) }
}

/** What a button of the format bar makes of the text, with `from`–`to` marked. */
export function applyFormat(source: string, selStart: number, selEnd: number, kind: FormatKind, words: FormatWords): Formatted {
  const text = source.replace(/\r\n?/g, '\n')
  const [from, to] = [Math.max(0, Math.min(selStart, selEnd)), Math.min(text.length, Math.max(selStart, selEnd))]
  const chosen = text.slice(from, to)
  const mark = WRAP[kind]
  if (mark) return wrap(text, from, to, mark)
  switch (kind) {
    case 'codeblock':
      return codeBlock(text, from, to)
    case 'link': {
      const name = chosen.trim() || words.text
      const made = `[${name}](https://)`
      const out = text.slice(0, from) + made + text.slice(to)
      // With a name given the address is typed next; without, the name.
      return chosen.trim() ? { text: out, start: from + name.length + 3, end: from + made.length - 1 } : { text: out, start: from + 1, end: from + 1 + name.length }
    }
    case 'notelink': {
      const out = `${text.slice(0, from)}[[${chosen}]]${text.slice(to)}`
      const caret = chosen ? from + chosen.length + 4 : from + 2
      return { text: out, start: caret, end: caret }
    }
    case 'table': {
      const head = `${words.column} 1`
      const made = ownLines(text, to, `| ${head} | ${words.column} 2 |\n| --- | --- |\n|  |  |`)
      return { text: made.text, start: made.at + 2, end: made.at + 2 + head.length }
    }
    case 'rule': {
      const made = ownLines(text, to, '---')
      // At the end, a new line waits below the rule.
      const out = made.after === made.text.length ? `${made.text}\n` : made.text
      const caret = made.after === made.text.length ? out.length : made.after
      return { text: out, start: caret, end: caret }
    }
    default:
      return lines(text, from, to, kind)
  }
}

/** The format a key press asks for (⌘B, ⌘I), or null. */
export function formatOfKey(e: { key: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean }): FormatKind | null {
  if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return null
  const key = e.key.toLowerCase()
  return key === 'b' ? 'bold' : key === 'i' ? 'italic' : null
}
