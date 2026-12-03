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
  lines[line] = l.replace(/^(\s*[-*]\s+)\[( |x|X)\]/, (_, head: string, mark: string) => `${head}[${mark === ' ' ? 'x' : ' '}]`)
  return lines.join('\n')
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
