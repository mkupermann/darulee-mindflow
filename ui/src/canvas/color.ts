/** `#rrggbb[aa]` → `rgba(...)`, understood by every SVG renderer. */
export function css(color: string | undefined): string {
  if (!color) return 'none'
  const m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(color)
  if (!m) return color
  const n = parseInt(m[1], 16)
  const a = m[2] === undefined ? 1 : parseInt(m[2], 16) / 255
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.round(a * 1000) / 1000})`
}

export function alpha(color: string | undefined): number {
  const m = /^#[0-9a-f]{6}([0-9a-f]{2})$/i.exec(color ?? '')
  return m ? parseInt(m[1], 16) / 255 : 1
}

/** `#rrggbb` part for `<input type="color">`. */
export function rgbHex(color: string | undefined): string {
  const m = /^(#[0-9a-f]{6})/i.exec(color ?? '')
  return m ? m[1].toLowerCase() : '#000000'
}

/** Stroke dash pattern for a line of width `w`. */
export function dashArray(dash: string | undefined, w: number): string | undefined {
  switch (dash) {
    case 'dashed':
      return `${4 * w} ${3 * w}`
    case 'dotted':
      return `0 ${2 * w}`
    case 'dash_dot':
      return `${5 * w} ${2.5 * w} 0 ${2.5 * w}`
    default:
      return undefined
  }
}
