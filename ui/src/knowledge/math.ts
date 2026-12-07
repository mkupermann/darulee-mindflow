// Formulas in notes: TeX between `$…$` (in the text) or `$$…$$` (on its own
// lines) is typeset with KaTeX. KaTeX escapes everything it outputs, and with
// `trust: false` commands that could add links or HTML (\href, \url,
// \htmlClass …) are refused, so the returned markup is safe to insert.

import katex from 'katex'
import 'katex/dist/katex.min.css'

const cache = new Map<string, string>()

/** HTML (with MathML for screen readers) for a formula; a mistake shows the TeX in red instead of failing. */
export function mathHtml(tex: string, display: boolean): string {
  const key = `${display ? 'D' : 'I'}${tex}`
  let html = cache.get(key)
  if (html === undefined) {
    html = katex.renderToString(tex, {
      displayMode: display,
      throwOnError: false,
      trust: false,
      strict: 'ignore',
      output: 'htmlAndMathml',
      maxExpand: 1000,
    })
    if (cache.size > 500) cache.clear()
    cache.set(key, html)
  }
  return html
}

/**
 * `$…$` in running text. Like Pandoc: the opening `$` is followed and the closing
 * `$` preceded by a non-space, and the closing one is not followed by a digit,
 * so prices such as "5 $ und 6 $" or "$5 and $6" stay text. `\$` is a dollar sign.
 */
export const INLINE_MATH = String.raw`(\\\$)|(\$\$[^$\n]+?\$\$)|(\$[^\s$](?:[^$\n]*?[^\s$\\])?\$(?!\d))`
