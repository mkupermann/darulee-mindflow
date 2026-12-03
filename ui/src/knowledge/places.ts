// Addresses of places a link can lead to: a topic (with its branch), a sheet,
// a note, or a section of a note. They are plain strings so that they work
// as link targets on topics (`url`) and as Markdown links in notes.
//
//   topic:<sheet id>/<node id>
//   sheet:<sheet id>
//   note:<note name>             note:<note name>#<heading>

export type Place = { kind: 'topic'; sheet: string; node: string } | { kind: 'sheet'; sheet: string } | { kind: 'note'; name: string; heading: string | null }

export const topicUrl = (sheet: string, node: string) => `topic:${sheet}/${node}`
export const sheetUrl = (sheet: string) => `sheet:${sheet}`
export const noteUrl = (name: string, heading?: string | null) => `note:${name}${heading ? `#${heading}` : ''}`

export function parsePlace(url: string): Place | null {
  // Links written into notes have spaces and brackets encoded.
  try {
    url = decodeURIComponent(url)
  } catch {
    // Not encoded: taken as it is.
  }
  if (url.startsWith('topic:')) {
    const [sheet, node] = url.slice(6).split('/')
    return sheet && node ? { kind: 'topic', sheet, node } : null
  }
  if (url.startsWith('sheet:')) return url.length > 6 ? { kind: 'sheet', sheet: url.slice(6) } : null
  if (url.startsWith('note:')) {
    const rest = url.slice(5)
    const hash = rest.indexOf('#')
    const name = (hash < 0 ? rest : rest.slice(0, hash)).trim()
    const heading = hash < 0 ? null : rest.slice(hash + 1).trim() || null
    return name ? { kind: 'note', name, heading } : null
  }
  return null
}

/** Headings of a Markdown note, in order (levels 1 to 3, as the preview shows them). */
export function headingsOf(markdown: string): { level: number; text: string }[] {
  const out: { level: number; text: string }[] = []
  for (const line of markdown.replace(/\r\n?/g, '\n').split('\n')) {
    const h = /^(#{1,3})\s+(.*\S)\s*$/.exec(line)
    if (h) out.push({ level: h[1].length, text: h[2] })
  }
  return out
}

/** A heading as a key for finding it again: lower case, runs of other characters as one dash. */
export function headingKey(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFC')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '')
}

/** A Markdown link whose text cannot break the syntax. */
export function markdownLink(label: string, url: string): string {
  const text = label.replace(/\s+/g, ' ').replace(/[[\]]/g, '').trim() || url
  const safe = url.replace(/[()\s%]/g, (c) => ({ '(': '%28', ')': '%29', '%': '%25' })[c] ?? '%20')
  return `[${text}](${safe})`
}
