import { mathHtml } from './math'

/** A typeset formula; KaTeX escapes its output and adds no links (see `math.ts`). The TeX is the tooltip. */
export function Formula({ tex, display }: { tex: string; display: boolean }) {
  const Tag = display ? 'div' : 'span'
  return <Tag className={display ? 'math math-display' : 'math'} title={tex} dangerouslySetInnerHTML={{ __html: mathHtml(tex, display) }} />
}
