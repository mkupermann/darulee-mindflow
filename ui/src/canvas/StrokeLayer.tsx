// Freehand strokes on the canvas. Each stroke is a filled outline drawn in
// sheet units inside one scaled group, so zooming and panning change a single
// transform and the outlines stay as they are.

import { memo } from 'react'
import { BRISTLES, LOOKS, reach, strokeBounds, strokeBristles, strokeOpacity, strokePath } from '../draw/strokes'
import type { Stroke } from '../generated/Stroke'
import type { StrokeTool } from '../generated/StrokeTool'
import { toScreen, visibleWorld, type Viewport } from './viewport'
import { relativeTo, type Affine } from '../draw/transform'

/** Sheet coordinates are drawn relative to a nearby base point, so that numbers stay small far from the origin. */
const BASE_STEP = 4096

export function strokeBase(vp: Viewport): { x: number; y: number } {
  return { x: Math.round(vp.cx / BASE_STEP) * BASE_STEP, y: Math.round(vp.cy / BASE_STEP) * BASE_STEP }
}

/** The transform of the group strokes are drawn in. */
export function strokeTransform(vp: Viewport): string {
  const o = toScreen(vp, strokeBase(vp))
  return `translate(${o.x},${o.y}) scale(${vp.zoom})`
}

/** Grain of pencil and crayon: the paper lets through only part of the colour. */
export function StrokeDefs() {
  return (
    <>
      <filter id="stk-grain" x="-5%" y="-5%" width="110%" height="110%" colorInterpolationFilters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency="1.6 1.25" numOctaves="3" seed="7" result="noise" />
        <feColorMatrix in="noise" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  2.6 0 0 0 -0.55" result="paper" />
        <feComposite in="SourceGraphic" in2="paper" operator="in" />
      </filter>
      <filter id="stk-coarse" x="-5%" y="-5%" width="110%" height="110%" colorInterpolationFilters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency="0.55" numOctaves="3" seed="11" result="noise" />
        <feColorMatrix in="noise" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  3.2 0 0 0 -0.95" result="paper" />
        <feComposite in="SourceGraphic" in2="paper" operator="in" />
      </filter>
    </>
  )
}

/** Blur of the airbrush relative to the tip. */
export const softBlur = (width: number) => width * 0.32

export function textureFilter(tool: StrokeTool, softId: string): string | undefined {
  const texture = LOOKS[tool].texture
  if (texture === 'grain') return 'url(#stk-grain)'
  if (texture === 'coarse') return 'url(#stk-coarse)'
  if (texture === 'soft') return `url(#${softId})`
  return undefined
}

export const StrokeView = memo(function StrokeView({ stroke, dx, dy, faded, selected, zoom }: { stroke: Stroke; dx: number; dy: number; faded: boolean; selected: boolean; zoom: number }) {
  const look = LOOKS[stroke.tool]
  const key = `stk-${stroke.id.replace(/[^a-zA-Z0-9]/g, '')}`
  const soft = look.texture === 'soft'
  // The blur needs room around the outline; the region is given in the
  // units of the stroke, because a share of a thin outline would be too little.
  const b = soft ? strokeBounds(stroke) : null
  const box = selected ? strokeBounds(stroke) : null
  return (
    <g transform={`translate(${dx},${dy})`} data-stroke={stroke.id} opacity={faded ? 0.25 : undefined}>
      {b && (
        <filter id={key} filterUnits="userSpaceOnUse" x={b.x - stroke.origin.x} y={b.y - stroke.origin.y} width={b.w} height={b.h} colorInterpolationFilters="sRGB">
          <feGaussianBlur stdDeviation={softBlur(stroke.width)} />
        </filter>
      )}
      <path
        d={strokePath(stroke)}
        fill={stroke.color}
        fillOpacity={stroke.tool === 'brush' ? strokeOpacity(stroke) * 0.62 : strokeOpacity(stroke)}
        filter={textureFilter(stroke.tool, key)}
        style={look.multiply ? { mixBlendMode: 'multiply' } : undefined}
      />
      {stroke.tool === 'brush' &&
        // Bristles: streaks of more paint inside the stroke, as a real brush leaves them.
        strokeBristles(stroke).map((d, i) => <path key={i} d={d} fill={stroke.color} fillOpacity={strokeOpacity(stroke) * BRISTLES[i].opacity} />)}
      {box && (
        <rect
          className="stroke-selection"
          x={box.x - stroke.origin.x}
          y={box.y - stroke.origin.y}
          width={box.w}
          height={box.h}
          fill="none"
          stroke="var(--selection)"
          strokeWidth={1.5 / zoom}
          strokeDasharray={`${5 / zoom} ${3 / zoom}`}
        />
      )}
    </g>
  )
})

interface Props {
  strokes: Stroke[]
  viewport: Viewport
  /** Strokes the eraser has touched so far. */
  fading?: Set<string>
  /** Everything is drawn, not only what is in view (export). */
  all?: boolean
  /** Opacity of the layer as a whole (0 to 1). */
  opacity?: number
  /** Strokes shown as selected. */
  selected?: Set<string>
  /** The selected strokes are being dragged by this much (sheet units). */
  offset?: { dx: number; dy: number } | null
  /** The selected strokes are being scaled or turned by this map (sheet coordinates). */
  matrix?: Affine | null
}

export function StrokeLayer({ strokes, viewport: vp, fading, all, opacity = 1, selected, offset, matrix }: Props) {
  if (!strokes.length) return null
  const base = strokeBase(vp)
  const view = visibleWorld(vp)
  const shown = all
    ? strokes
    : strokes.filter((s) => {
        const b = strokeBounds(s)
        const m = reach(s)
        return b.x - m < view.x + view.w && b.x + b.w + m > view.x && b.y - m < view.y + view.h && b.y + b.h + m > view.y
      })
  return (
    <g className="strokes" transform={strokeTransform(vp)} opacity={opacity < 1 ? opacity : undefined}>
      {shown.map((s) => {
        const sel = selected?.has(s.id) ?? false
        const move = sel && offset ? offset : null
        if (sel && matrix) {
          const m = relativeTo(matrix, base)
          return (
            <g key={s.id} transform={`matrix(${m.a},${m.b},${m.c},${m.d},${m.e},${m.f})`}>
              <StrokeView stroke={s} dx={s.origin.x - base.x} dy={s.origin.y - base.y} faded={false} selected={false} zoom={vp.zoom} />
            </g>
          )
        }
        return <StrokeView key={s.id} stroke={s} dx={s.origin.x - base.x + (move?.dx ?? 0)} dy={s.origin.y - base.y + (move?.dy ?? 0)} faded={fading?.has(s.id) ?? false} selected={sel} zoom={vp.zoom} />
      })}
    </g>
  )
}
