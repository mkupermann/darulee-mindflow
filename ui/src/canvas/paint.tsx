import type { ReactNode } from 'react'
import type { Fill } from '../generated/Fill'
import { css } from './color'

/** Paint for a fill; gradients and patterns get a definition in `defs`. */
export function paint(fill: Fill, id: string, defs: ReactNode[]): string {
  switch (fill.type) {
    case 'none':
    case 'image':
      return 'none'
    case 'solid':
      return css(fill.color)
    case 'linear': {
      const a = (fill.angle * Math.PI) / 180
      const dx = Math.cos(a) / 2
      const dy = Math.sin(a) / 2
      defs.push(
        <linearGradient key={id} id={id} x1={0.5 - dx} y1={0.5 - dy} x2={0.5 + dx} y2={0.5 + dy}>
          <stop offset="0" stopColor={css(fill.from)} />
          <stop offset="1" stopColor={css(fill.to)} />
        </linearGradient>,
      )
      return `url(#${id})`
    }
    case 'radial':
      defs.push(
        <radialGradient key={id} id={id}>
          <stop offset="0" stopColor={css(fill.inner)} />
          <stop offset="1" stopColor={css(fill.outer)} />
        </radialGradient>,
      )
      return `url(#${id})`
    case 'pattern': {
      const s = 8
      const fg = css(fill.color)
      const shapes = {
        dots: <circle cx={s / 2} cy={s / 2} r={1.3} fill={fg} />,
        stripes: <path d={`M0,${s} L${s},0 M-2,2 L2,-2 M${s - 2},${s + 2} L${s + 2},${s - 2}`} stroke={fg} strokeWidth={1.2} />,
        grid: <path d={`M0,0 H${s} M0,0 V${s}`} stroke={fg} strokeWidth={1} />,
        crosshatch: <path d={`M0,${s} L${s},0 M0,0 L${s},${s}`} stroke={fg} strokeWidth={0.9} />,
      }[fill.pattern]
      defs.push(
        <pattern key={id} id={id} width={s} height={s} patternUnits="userSpaceOnUse">
          <rect width={s} height={s} fill={css(fill.background)} />
          {shapes}
        </pattern>,
      )
      return `url(#${id})`
    }
  }
}
