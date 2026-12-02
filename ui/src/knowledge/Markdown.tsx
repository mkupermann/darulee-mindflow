import { renderBlocks } from './markdownRender'

/**
 * Small, safe Markdown renderer for notes: headings, paragraphs, bullet,
 * numbered and check lists, bold, italic, inline code and links. It builds
 * React elements and never injects HTML; links are limited to http(s) and mailto.
 */
export function Markdown({ source, onLink }: { source: string; onLink?: (url: string) => void }) {
  return <div className="markdown">{renderBlocks(source, onLink)}</div>
}
