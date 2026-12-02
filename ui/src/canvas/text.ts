export const FONT_FAMILY = '"Inter Variable", Inter, system-ui, sans-serif'

/** Returns the advance width of `text` in pixels for a CSS font string. */
export type MeasureFn = (text: string, font: string) => number

const cache = new Map<string, number>()
let ctx: CanvasRenderingContext2D | null = null

export const measureWithCanvas: MeasureFn = (text, font) => {
  const key = `${font}|${text}`
  const hit = cache.get(key)
  if (hit !== undefined) return hit
  ctx ??= document.createElement('canvas').getContext('2d')
  if (!ctx) return text.length * 8
  ctx.font = font
  const w = ctx.measureText(text).width
  cache.set(key, w)
  return w
}

/** Call after web fonts finish loading; earlier measurements used a fallback font. */
export function clearMeasureCache() {
  cache.clear()
}

/**
 * Wraps text into lines no wider than `maxWidth`. Explicit newlines are kept,
 * long words are broken by character.
 */
export function wrapText(text: string, font: string, maxWidth: number, measure: MeasureFn): string[] {
  const out: string[] = []
  for (const paragraph of text.split('\n')) {
    const words = paragraph.split(/(\s+)/).filter((w) => w.length > 0)
    let line = ''
    for (let word of words) {
      if (measure((line + word).trimEnd(), font) <= maxWidth) {
        line += word
        continue
      }
      if (line.trim() !== '') {
        out.push(line.trimEnd())
        line = ''
        word = word.trimStart()
        if (word === '') continue
      }
      if (measure(word, font) <= maxWidth) {
        line = word
        continue
      }
      // A single word wider than the line is broken by character.
      for (const ch of word) {
        if (line && measure(line + ch, font) > maxWidth) {
          out.push(line)
          line = ''
        }
        line += ch
      }
    }
    out.push(line.trimEnd())
  }
  return out
}
