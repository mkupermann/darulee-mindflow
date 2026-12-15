// Small edits on the Markdown text of a note, by line.

/** The text with `count` lines from line `from` replaced by `text` (which may have several lines). */
export function replaceLines(source: string, from: number, count: number, text: string): string {
  const lines = source.replace(/\r\n?/g, '\n').split('\n')
  lines.splice(from, count, ...text.split('\n'))
  return lines.join('\n')
}

/** The text with the check box on `line` ticked or cleared. Other lines stay as they are. */
export function toggleCheck(source: string, line: number): string {
  const lines = source.replace(/\r\n?/g, '\n').split('\n')
  const l = lines[line]
  if (l === undefined) return source
  // A box that says "in progress", "blocked" or "cancelled" counts as not ticked.
  lines[line] = l.replace(/^(\s*[-*]\s+)\[( |x|X|\/|!|-)\]/, (_, head: string, mark: string) => `${head}[${mark.toLowerCase() === 'x' ? ' ' : 'x'}]`)
  return lines.join('\n')
}

/**
 * Makes tasks of what is marked: check boxes that count as tasks everywhere.
 * Whole lines (or the line with the caret) become check-box items in place;
 * words marked inside a line become a task of their own below that line, so
 * the sentence stays as it was. Returns the new text and what to mark in it.
 */
export function makeTasks(source: string, selStart: number, selEnd: number): { text: string; start: number; end: number } {
  const text = source.replace(/\r\n?/g, '\n')
  const [from, to] = [Math.min(selStart, selEnd), Math.max(selStart, selEnd)]
  const lineStart = text.lastIndexOf('\n', from - 1) + 1
  const nextBreak = text.indexOf('\n', to)
  const lineEnd = nextBreak < 0 ? text.length : nextBreak
  const marked = text.slice(from, to)
  const block = text.slice(lineStart, lineEnd)
  // Words inside one line: a new task below it.
  if (marked.trim() && !marked.includes('\n') && marked.trim() !== block.trim() && !/^\s*([-*+]|\d+[.)])\s+(\[.\]\s+)?$/.test(block.replace(marked, '').trimEnd() + ' ')) {
    const task = `- [ ] ${marked.trim().replace(/\s+/g, ' ')}`
    const out = `${text.slice(0, lineEnd)}\n${task}${text.slice(lineEnd)}`
    return { text: out, start: lineEnd + 1, end: lineEnd + 1 + task.length }
  }
  const lines = block.split('\n').map((line) => {
    if (!line.trim() || /^\s*([-*+]|\d+[.)])\s+\[.\]\s/.test(line)) return line
    const item = /^(\s*(?:[-*+]|\d+[.)])\s+)(.*)$/.exec(line)
    if (item) return `${item[1]}[ ] ${item[2]}`
    const indent = /^\s*/.exec(line)![0]
    return `${indent}- [ ] ${line.trim().replace(/^#+\s+/, '')}`
  })
  const made = lines.join('\n')
  if (made === block) return { text: source, start: selStart, end: selEnd }
  return { text: text.slice(0, lineStart) + made + text.slice(lineEnd), start: lineStart, end: lineStart + made.length }
}

export interface NotesLayout {
  /** Width of the list of notes in pixels. */
  list: number
  /** Share of the text side when both sides are shown (0.2 to 0.8). */
  split: number
  mode: 'both' | 'text' | 'preview'
}

export const DEFAULT_LAYOUT: NotesLayout = { list: 250, split: 0.5, mode: 'both' }

export function parseLayout(raw: string | null): NotesLayout {
  try {
    const v = JSON.parse(raw ?? '{}') as Partial<NotesLayout>
    return {
      list: typeof v.list === 'number' ? clamp(v.list, 160, 480) : DEFAULT_LAYOUT.list,
      split: typeof v.split === 'number' ? clamp(v.split, 0.2, 0.8) : DEFAULT_LAYOUT.split,
      mode: v.mode === 'text' || v.mode === 'preview' ? v.mode : 'both',
    }
  } catch {
    return DEFAULT_LAYOUT
  }
}

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
