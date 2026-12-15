import { headingKey } from './places'
import type { ReactNode } from 'react'
import { Formula } from './Formula'
import { INLINE_MATH } from './math'

export type Block =
  | { kind: 'h'; level: number; text: string }
  | { kind: 'p'; text: string }
  /** `depth`: how many items of the list an item lies under (0 at the margin). */
  | { kind: 'ul' | 'ol'; items: { text: string; checked: boolean | null; depth: number }[] }
  /** A displayed formula: `$$…$$` on one line, or the lines between two `$$` lines. */
  | { kind: 'math'; tex: string }
  /** Lines beginning with `>`. */
  | { kind: 'quote'; text: string }
  /** The lines between two fences, as written. */
  | { kind: 'code'; text: string }
  /** `align`: per column, from the colons in the line of dashes. */
  | { kind: 'table'; head: string[]; rows: string[][]; align: ('left' | 'center' | 'right' | null)[] }
  | { kind: 'hr' }

/** A block with the lines of the source it comes from (`to` excluded) and, for lists, the line of each item. */
export type LocatedBlock = { block: Block; from: number; to: number; itemLines: number[] }

export function parseLocated(source: string): LocatedBlock[] {
  const out: LocatedBlock[] = []
  let para: string[] = []
  let paraFrom = 0
  /** Per list: the indents of the items the current one lies under, itself last. */
  const indents = new Map<LocatedBlock, number[]>()
  const flush = (at: number) => {
    if (para.length) out.push({ block: { kind: 'p', text: para.join(' ') }, from: paraFrom, to: at, itemLines: [] })
    para = []
  }
  const lines = source.replace(/\r\n?/g, '\n').split('\n')
  /** An open `$$` block: its first line and the TeX so far. */
  let math: { from: number; tex: string[] } | null = null
  /** An open fence: its first line and the code so far. */
  let code: { from: number; text: string[] } | null = null
  /** Lines already taken by a table. */
  let taken = 0
  const cells = (row: string) => row.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim())
  const DASHES = /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/
  lines.forEach((raw, i) => {
    if (i < taken) return
    const line = raw.trimEnd()
    const fenced = code as { from: number; text: string[] } | null
    if (fenced) {
      if (!/^\s*```\s*$/.test(line)) return void fenced.text.push(raw)
      out.push({ block: { kind: 'code', text: fenced.text.join('\n') }, from: fenced.from, to: i + 1, itemLines: [] })
      code = null
      return
    }
    const block = math as { from: number; tex: string[] } | null
    if (block) {
      const end = /^(.*?)\$\$\s*$/.exec(line)
      if (!end) return void block.tex.push(line)
      if (end[1].trim()) block.tex.push(end[1])
      out.push({ block: { kind: 'math', tex: block.tex.join('\n').trim() }, from: block.from, to: i + 1, itemLines: [] })
      math = null
      return
    }
    if (/^\s*```/.test(line)) {
      flush(i)
      code = { from: i, text: [] }
      return
    }
    if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      flush(i)
      out.push({ block: { kind: 'hr' }, from: i, to: i + 1, itemLines: [] })
      return
    }
    const quote = /^\s*>\s?(.*)$/.exec(line)
    if (quote) {
      flush(i)
      const last = out[out.length - 1]
      if (last && last.block.kind === 'quote' && last.to === i) {
        last.block.text = `${last.block.text} ${quote[1].trim()}`.trim()
        last.to = i + 1
      } else out.push({ block: { kind: 'quote', text: quote[1].trim() }, from: i, to: i + 1, itemLines: [] })
      return
    }
    if (/^\s*\|/.test(line) && i + 1 < lines.length && DASHES.test(lines[i + 1]) && lines[i + 1].includes('-')) {
      flush(i)
      const head = cells(line)
      const align = cells(lines[i + 1]).map((c) => (c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : c.startsWith(':') ? 'left' : null))
      let end = i + 2
      const rows: string[][] = []
      while (end < lines.length && lines[end].trim() && lines[end].includes('|')) {
        const row = cells(lines[end++])
        rows.push(head.map((_, c) => row[c] ?? ''))
      }
      out.push({ block: { kind: 'table', head, rows, align: head.map((_, c) => align[c] ?? null) }, from: i, to: end, itemLines: [] })
      taken = end
      return
    }
    const one = /^\s*\$\$(.+)\$\$$/.exec(line)
    if (one && !one[1].includes('$$')) {
      flush(i)
      out.push({ block: { kind: 'math', tex: one[1].trim() }, from: i, to: i + 1, itemLines: [] })
      return
    }
    const open = /^\s*\$\$([^$]*)$/.exec(line)
    if (open) {
      flush(i)
      math = { from: i, tex: open[1].trim() ? [open[1]] : [] }
      return
    }
    const h = /^(#{1,3})\s+(.*)$/.exec(line)
    const ul = /^\s*[-*]\s+(?:\[( |x|X|\/|!|-)\]\s+)?(.*)$/.exec(line)
    const ol = /^\s*\d+[.)]\s+(.*)$/.exec(line)
    if (!line.trim()) {
      flush(i)
    } else if (h) {
      flush(i)
      out.push({ block: { kind: 'h', level: h[1].length, text: h[2] }, from: i, to: i + 1, itemLines: [] })
    } else if (ul || ol) {
      flush(i)
      const kind = ul ? 'ul' : 'ol'
      const indent = [...(/^\s*/.exec(raw)?.[0] ?? '')].reduce((n, c) => n + (c === '\t' ? 4 : 1), 0)
      const item = ul ? { text: ul[2], checked: ul[1] === undefined ? null : ul[1].toLowerCase() === 'x', depth: 0 } : { text: ol![1], checked: null, depth: 0 }
      const last = out[out.length - 1]
      if (last && last.block.kind === kind && last.to === i) {
        // Deeper than the item above: one step in. Otherwise as deep as the last item not further in.
        const steps = indents.get(last) ?? []
        while (steps.length && steps[steps.length - 1] > indent) steps.pop()
        if (!steps.length || steps[steps.length - 1] < indent) steps.push(indent)
        item.depth = steps.length - 1
        last.block.items.push(item)
        last.itemLines.push(i)
        last.to = i + 1
      } else {
        const made: LocatedBlock = { block: { kind, items: [item] }, from: i, to: i + 1, itemLines: [i] }
        indents.set(made, [indent])
        out.push(made)
      }
    } else {
      if (!para.length) paraFrom = i
      para.push(line.trim())
    }
  })
  flush(lines.length)
  // A fence never closed takes the rest.
  const open = code as { from: number; text: string[] } | null
  if (open) out.push({ block: { kind: 'code', text: open.text.join('\n') }, from: open.from, to: lines.length, itemLines: [] })
  // A `$$` never closed is shown as the text it is, not swallowed.
  const unclosed = math as { from: number; tex: string[] } | null
  if (unclosed) {
    const text = lines.slice(unclosed.from).map((l) => l.trim()).filter(Boolean).join(' ')
    out.push({ block: { kind: 'p', text: text.replaceAll('$', '\\$') }, from: unclosed.from, to: lines.length, itemLines: [] })
  }
  return out
}

export function parseBlocks(source: string): Block[] {
  return parseLocated(source).map((b) => b.block)
}

// Web, e-mail, and places inside the app (topics, sheets, notes and their sections).
const SAFE_URL = /^(https?:\/\/|mailto:|topic:|sheet:|note:)/i

const INLINE = new RegExp(String.raw`(\x60[^\x60]+\x60)|(\*\*[^*]+\*\*)|(\*[^*]+\*|_[^_]+_)|(\[[^\]]+\]\([^)\s]+\))|(\[\[[^\]\n]+\]\])|` + INLINE_MATH + String.raw`|(~~[^~\n]+~~)|(==[^=\n]+==)`, 'g')

/** Inline formatting: `code`, **bold**, *italic* / _italic_, ~~struck~~, ==marked==, [text](url), [[note]], $formula$. */
export function renderInline(text: string, onLink?: (url: string) => void, key = 'i'): ReactNode[] {
  const out: ReactNode[] = []
  const re = new RegExp(INLINE)
  let last = 0
  let m: RegExpExecArray | null
  let n = 0
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index))
    const k = `${key}${n++}`
    const tok = m[0]
    if (m[1]) out.push(<code key={k}>{tok.slice(1, -1)}</code>)
    else if (m[6]) out.push('$')
    else if (m[7] || m[8]) out.push(<Formula key={k} tex={m[7] ? tok.slice(2, -2) : tok.slice(1, -1)} display={!!m[7]} />)
    else if (m[9]) out.push(<del key={k}>{renderInline(tok.slice(2, -2), onLink, k)}</del>)
    else if (m[10]) out.push(<mark key={k}>{renderInline(tok.slice(2, -2), onLink, k)}</mark>)
    else if (m[2]) out.push(<strong key={k}>{renderInline(tok.slice(2, -2), onLink, k)}</strong>)
    else if (m[3]) out.push(<em key={k}>{renderInline(tok.slice(1, -1), onLink, k)}</em>)
    else if (m[5]) {
      // [[Note]], [[Note|shown text]], [[Note#heading]]: a link into the note folder.
      const inner = tok.slice(2, -2)
      const target = inner.split('|')[0].trim()
      const label = inner.includes('|') ? inner.slice(inner.indexOf('|') + 1) : inner
      out.push(
        <a
          key={k}
          href="#"
          className="wikilink"
          onClick={(e) => {
            e.preventDefault()
            onLink?.(`note:${target.split('#')[0].trim()}${target.includes('#') ? `#${target.slice(target.indexOf('#') + 1).trim()}` : ''}`)
          }}
        >
          {label}
        </a>,
      )
    } else {
      const [, label, url] = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(tok)!
      out.push(
        SAFE_URL.test(url) ? (
          <a
            key={k}
            href={url}
            className={/^(topic|sheet|note):/i.test(url) ? 'placelink' : undefined}
            onClick={(e) => {
              e.preventDefault()
              onLink?.(url)
            }}
          >
            {label}
          </a>
        ) : (
          label
        ),
      )
    }
    last = m.index + tok.length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

export function renderBlocks(source: string, onLink?: (url: string) => void): ReactNode[] {
  return parseBlocks(source).map((b, i) => renderBlock(b, i, onLink))
}

/** Folding the items of a list: which items (by index) hide what is below them. */
export interface Fold {
  folded: ReadonlySet<number>
  toggle: (item: number) => void
  /** Words for the handle: "show" and "hide" what is below. */
  show: string
  hide: string
}

/** One block; `onCheck` makes the boxes of a check list clickable (item index), `fold` gives items with items below them a handle. */
export function renderBlock(b: Block, i: number, onLink?: (url: string) => void, onCheck?: (item: number) => void, fold?: Fold): ReactNode {
  {
    if (b.kind === 'h') {
      const Tag = (['h3', 'h4', 'h5'] as const)[b.level - 1]
      // A link to `note:Name#Heading` finds the section by this key.
      return (
        <Tag key={i} data-heading={headingKey(b.text)}>
          {renderInline(b.text, onLink, `b${i}`)}
        </Tag>
      )
    }
    if (b.kind === 'math') return <Formula key={i} tex={b.tex} display />
    if (b.kind === 'p') return <p key={i}>{renderInline(b.text, onLink, `b${i}`)}</p>
    if (b.kind === 'hr') return <hr key={i} />
    if (b.kind === 'quote')
      return (
        <blockquote key={i}>
          <p>{renderInline(b.text, onLink, `b${i}`)}</p>
        </blockquote>
      )
    if (b.kind === 'code')
      return (
        <pre key={i}>
          <code>{b.text}</code>
        </pre>
      )
    if (b.kind === 'table') {
      const style = (c: number) => (b.align[c] && b.align[c] !== 'left' ? { textAlign: b.align[c]! } : undefined)
      return (
        <table key={i}>
          <thead>
            <tr>
              {b.head.map((cell, c) => (
                <th key={c} style={style(c)}>
                  {renderInline(cell, onLink, `b${i}h${c}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {b.rows.map((row, r) => (
              <tr key={r}>
                {row.map((cell, c) => (
                  <td key={c} style={style(c)}>
                    {renderInline(cell, onLink, `b${i}r${r}c${c}`)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )
    }
    const List = b.kind
    /** The depth of a folded item: everything deeper that follows is hidden. Infinity when nothing is. */
    let hiddenBelow = Infinity
    return (
      <List key={i}>
        {b.items.map((item, j) => {
          if (item.depth > hiddenBelow) return null
          hiddenBelow = Infinity
          const parent = !!fold && (b.items[j + 1]?.depth ?? 0) > item.depth
          const closed = parent && fold!.folded.has(j)
          if (closed) hiddenBelow = item.depth
          const classes = [item.checked === null ? '' : 'check', item.depth ? 'sub' : ''].filter(Boolean).join(' ')
          return (
            <li key={j} className={classes || undefined} style={item.depth ? { marginLeft: item.depth * 22 } : undefined}>
              {parent && (
                <button type="button" className="md-fold" aria-expanded={!closed} aria-label={`${closed ? fold!.show : fold!.hide}: ${item.text}`} onClick={(e) => (e.stopPropagation(), fold!.toggle(j))}>
                  {closed ? '▸' : '▾'}
                </button>
              )}
              {item.checked !== null &&
                (onCheck ? (
                  <input type="checkbox" checked={item.checked} onChange={() => onCheck(j)} onClick={(e) => e.stopPropagation()} aria-label={item.text} />
                ) : (
                  <input type="checkbox" checked={item.checked} readOnly tabIndex={-1} />
                ))}
              {renderInline(item.text, onLink, `b${i}l${j}`)}
            </li>
          )
        })}
      </List>
    )
  }
}
