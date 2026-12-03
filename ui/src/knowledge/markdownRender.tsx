import { headingKey } from './places'
import type { ReactNode } from 'react'

type Block =
  | { kind: 'h'; level: number; text: string }
  | { kind: 'p'; text: string }
  | { kind: 'ul' | 'ol'; items: { text: string; checked: boolean | null }[] }

export function parseBlocks(source: string): Block[] {
  const blocks: Block[] = []
  let para: string[] = []
  const flush = () => {
    if (para.length) blocks.push({ kind: 'p', text: para.join(' ') })
    para = []
  }
  for (const raw of source.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trimEnd()
    const h = /^(#{1,3})\s+(.*)$/.exec(line)
    const ul = /^\s*[-*]\s+(?:\[( |x|X)\]\s+)?(.*)$/.exec(line)
    const ol = /^\s*\d+[.)]\s+(.*)$/.exec(line)
    if (!line.trim()) {
      flush()
    } else if (h) {
      flush()
      blocks.push({ kind: 'h', level: h[1].length, text: h[2] })
    } else if (ul || ol) {
      flush()
      const kind = ul ? 'ul' : 'ol'
      const item = ul ? { text: ul[2], checked: ul[1] === undefined ? null : ul[1] !== ' ' } : { text: ol![1], checked: null }
      const last = blocks[blocks.length - 1]
      if (last && last.kind === kind) last.items.push(item)
      else blocks.push({ kind, items: [item] })
    } else {
      para.push(line.trim())
    }
  }
  flush()
  return blocks
}

// Web, e-mail, and places inside the app (topics, sheets, notes and their sections).
const SAFE_URL = /^(https?:\/\/|mailto:|topic:|sheet:|note:)/i

/** Inline formatting: `code`, **bold**, *italic* / _italic_, [text](url). */
export function renderInline(text: string, onLink?: (url: string) => void, key = 'i'): ReactNode[] {
  const out: ReactNode[] = []
  const re = /(`[^`]+`)|(\*\*[^*]+\*\*)|(\*[^*]+\*|_[^_]+_)|(\[[^\]]+\]\([^)\s]+\))|(\[\[[^\]\n]+\]\])/g
  let last = 0
  let m: RegExpExecArray | null
  let n = 0
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index))
    const k = `${key}${n++}`
    const tok = m[0]
    if (m[1]) out.push(<code key={k}>{tok.slice(1, -1)}</code>)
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
  return parseBlocks(source).map((b, i) => {
    if (b.kind === 'h') {
      const Tag = (['h3', 'h4', 'h5'] as const)[b.level - 1]
      // A link to `note:Name#Heading` finds the section by this key.
      return (
        <Tag key={i} data-heading={headingKey(b.text)}>
          {renderInline(b.text, onLink, `b${i}`)}
        </Tag>
      )
    }
    if (b.kind === 'p') return <p key={i}>{renderInline(b.text, onLink, `b${i}`)}</p>
    const List = b.kind
    return (
      <List key={i}>
        {b.items.map((item, j) => (
          <li key={j} className={item.checked === null ? undefined : 'check'}>
            {item.checked !== null && <input type="checkbox" checked={item.checked} readOnly tabIndex={-1} />}
            {renderInline(item.text, onLink, `b${i}l${j}`)}
          </li>
        ))}
      </List>
    )
  })
}
