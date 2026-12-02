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
