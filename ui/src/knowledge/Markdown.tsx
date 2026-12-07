import { renderBlocks } from './markdownRender'

/**
 * Small, safe Markdown renderer for notes: headings, paragraphs, bullet,
 * numbered and check lists, bold, italic, inline code, links and formulas
 * (`$…$`, `$$…$$`). It builds React elements and injects no HTML from the note;
 * formulas are typeset by KaTeX, which escapes its output (see `math.ts`).
 * Links are limited to http(s), mailto and places inside the app.
 */
export function Markdown({ source, onLink }: { source: string; onLink?: (url: string) => void }) {
  return <div className="markdown">{renderBlocks(source, onLink)}</div>
}
