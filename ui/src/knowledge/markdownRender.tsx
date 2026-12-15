import { headingKey } from './places'
import type { ReactNode } from 'react'
import { Formula } from './Formula'
import { INLINE_MATH } from './math'

export type Block =
  | { kind: 'h'; level: number; text: string }
  | { kind: 'p'; text: string }
  | { kind: 'ul' | 'ol'; items: { text: string; checked: boolean | null }[] }
  /** A displayed formula: `$$…$$` on one line, or the lines between two `$$` lines. */
  | { kind: 'math'; tex: string }

/** A block with the lines of the source it comes from (`to` excluded) and, for lists, the line of each item. */
export type LocatedBlock = { block: Block; from: number; to: number; itemLines: number[] }

export function parseLocated(source: string): LocatedBlock[] {
  const out: LocatedBlock[] = []
  let para: string[] = []
  let paraFrom = 0
  const flush = (at: number) => {
    if (para.length) out.push({ block: { kind: 'p', text: para.join(' ') }, from: paraFrom, to: at, itemLines: [] })
    para = []
  }
  const lines = source.replace(/\r\n?/g, '\n').split('\n')
  /** An open `$$` block: its first line and the TeX so far. */
  let math: { from: number; tex: string[] } | null = null
  lines.forEach((raw, i) => {
    const line = raw.trimEnd()
    const block = math as { from: number; tex: string[] } | null
    if (block) {
      const end = /^(.*?)\$\$\s*$/.exec(line)
      if (!end) return void block.tex.push(line)
      if (end[1].trim()) block.tex.push(end[1])
      out.push({ block: { kind: 'math', tex: block.tex.join('\n').trim() }, from: block.from, to: i + 1, itemLines: [] })
      math = null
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
      const item = ul ? { text: ul[2], checked: ul[1] === undefined ? null : ul[1].toLowerCase() === 'x' } : { text: ol![1], checked: null }
      const last = out[out.length - 1]
      if (last && last.block.kind === kind && last.to === i) {
        last.block.items.push(item)
        last.itemLines.push(i)
        last.to = i + 1
      } else out.push({ block: { kind, items: [item] }, from: i, to: i + 1, itemLines: [i] })
    } else {
      if (!para.length) paraFrom = i
      para.push(line.trim())
    }
  })
  flush(lines.length)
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

const INLINE = new RegExp(String.raw`(\x60[^\x60]+\x60)|(\*\*[^*]+\*\*)|(\*[^*]+\*|_[^_]+_)|(\[[^\]]+\]\([^)\s]+\))|(\[\[[^\]\n]+\]\])|` + INLINE_MATH, 'g')

/** Inline formatting: `code`, **bold**, *italic* / _italic_, [text](url), [[note]], $formula$. */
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

/** One block; `onCheck` makes the boxes of a check list clickable (item index). */
export function renderBlock(b: Block, i: number, onLink?: (url: string) => void, onCheck?: (item: number) => void): ReactNode {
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
    const List = b.kind
    return (
      <List key={i}>
        {b.items.map((item, j) => (
          <li key={j} className={item.checked === null ? undefined : 'check'}>
            {item.checked !== null &&
              (onCheck ? (
                <input type="checkbox" checked={item.checked} onChange={() => onCheck(j)} onClick={(e) => e.stopPropagation()} aria-label={item.text} />
              ) : (
                <input type="checkbox" checked={item.checked} readOnly tabIndex={-1} />
              ))}
            {renderInline(item.text, onLink, `b${i}l${j}`)}
          </li>
        ))}
      </List>
    )
  }
}
