import { memo } from 'react'
import { ICON_PATHS } from './iconPaths'
import { BADGE_GAP, badgeSize, fontFor, LINE_HEIGHT, type Badge, type SceneNode } from './scene'

const PRIORITY_COLORS = ['#e03131', '#f76707', '#f59f00', '#74b816', '#868e96']

interface Props {
  n: SceneNode
  /** Screen position of the node's top-left corner. */
  sx: number
  sy: number
  zoom: number
  selected: boolean
  dropTarget: boolean
  hovered: boolean
  /** Which side children grow to, for the collapse toggle. */
  childSide: number
  editing: boolean
}

/**
 * One topic, drawn in world units inside a translate+scale group so all
 * numbers inside stay small and the drawing is resolution independent.
 */
export const NodeView = memo(function NodeView({ n, sx, sy, zoom, selected, dropTarget, hovered, childSide, editing }: Props) {
  const { style, w, h, color } = n
  const underlined = n.depth >= 2
  const central = n.isCentral && n.depth === 0
  const bs = badgeSize(style)
  const prefixW = n.prefix.length * (bs + BADGE_GAP)
  const textH = n.lines.length * style.fontSize * LINE_HEIGHT
  const textTop = (h - textH) / 2
  const showText = style.fontSize * zoom >= 4
  const textColor = central ? 'var(--central-text)' : 'var(--fg)'
  const inv = 1 / zoom

  return (
    <g transform={`translate(${sx},${sy}) scale(${zoom})`} data-node={n.id} className="node">
      {central && <rect width={w} height={h} rx={style.radius} fill="var(--central-fill)" />}
      {!central && !underlined && (
        <rect
          width={w}
          height={h}
          rx={style.radius}
          fill={color}
          fillOpacity={0.13}
          stroke={color}
          strokeWidth={1.5}
        />
      )}
      {underlined && (
        <>
          <rect width={w} height={h} rx={style.radius} fill="transparent" />
          <line x1={0} y1={h} x2={w} y2={h} stroke={color} strokeWidth={2} strokeLinecap="round" />
        </>
      )}

      {showText && !editing && (
        <text
          x={style.padX + prefixW}
          fontFamily="Inter Variable, Inter, system-ui, sans-serif"
          fontSize={style.fontSize}
          fontWeight={style.fontWeight}
          fill={textColor}
          style={{ font: fontFor(style) }}
        >
          {n.lines.map((line, i) => (
            <tspan key={i} x={style.padX + prefixW} y={textTop + (i + 0.5) * style.fontSize * LINE_HEIGHT + style.fontSize * 0.36}>
              {line || '\u00a0'}
            </tspan>
          ))}
        </text>
      )}
      {!showText && (
        <rect
          x={style.padX + prefixW}
          y={h / 2 - style.fontSize * 0.3}
          width={n.textWidth}
          height={style.fontSize * 0.6}
          rx={style.fontSize * 0.3}
          fill={textColor}
          opacity={0.35}
        />
      )}

      {showText &&
        n.prefix.map((b, i) => (
          <BadgeView key={`p${i}`} badge={b} x={style.padX + i * (bs + BADGE_GAP)} y={(h - bs) / 2} size={bs} light={central} />
        ))}
      {showText &&
        n.suffix.map((b, i) => (
          <BadgeView
            key={`s${i}`}
            badge={b}
            x={w - style.padX - (n.suffix.length - i) * (bs + BADGE_GAP) + BADGE_GAP}
            y={(h - bs) / 2}
            size={bs}
            light={central}
          />
        ))}

      {(selected || dropTarget) && (
        <rect
          x={-4 * inv}
          y={-4 * inv}
          width={w + 8 * inv}
          height={h + 8 * inv}
          rx={style.radius + 4 * inv}
          fill="none"
          stroke="var(--selection)"
          strokeWidth={2 * inv}
          strokeDasharray={dropTarget ? `${6 * inv} ${4 * inv}` : undefined}
          className="selection-ring"
        />
      )}

      {n.node.children.length > 0 && zoom >= 0.4 && (n.node.collapsed || hovered || selected) && (
        <g
          data-toggle={n.id}
          className="collapse-toggle"
          transform={`translate(${childSide > 0 ? w + 10 * inv : -10 * inv},${underlined ? h : h / 2}) scale(${inv})`}
        >
          <circle r={n.node.collapsed ? 10 : 7} fill="var(--panel)" stroke="var(--muted)" strokeWidth={1.2} />
          {n.node.collapsed ? (
            <text textAnchor="middle" y={3.5} fontSize={10} fontWeight={600} fill="var(--fg)" fontFamily="Inter Variable, system-ui">
              {n.descendants > 99 ? '99+' : n.descendants}
            </text>
          ) : (
            <line x1={-3.5} x2={3.5} stroke="var(--muted)" strokeWidth={1.5} strokeLinecap="round" />
          )}
        </g>
      )}
    </g>
  )
})

function BadgeView({ badge, x, y, size, light }: { badge: Badge; x: number; y: number; size: number; light: boolean }) {
  const r = size / 2
  const stroke = light ? 'var(--central-text)' : 'var(--muted)'
  const icon = (path: string, count: number) => (
    <g transform={`translate(${x},${y})`}>
      <g transform={`scale(${size / 24})`}>
        <path d={path} fill="none" stroke={stroke} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      </g>
      {count > 1 && (
        <text x={size} y={size} fontSize={size * 0.5} fontWeight={600} fill={stroke} textAnchor="end" fontFamily="Inter Variable, system-ui">
          {count}
        </text>
      )}
    </g>
  )

  switch (badge.kind) {
    case 'task': {
      const colors: Record<string, string> = {
        open: stroke,
        in_progress: '#1c7ed6',
        blocked: '#e03131',
        done: '#2f9e44',
        cancelled: '#868e96',
      }
      const c = colors[badge.status] ?? stroke
      return (
        <g transform={`translate(${x + r},${y + r})`}>
          <circle r={r - 1} fill={badge.done ? c : 'none'} stroke={c} strokeWidth={1.6} />
          {badge.status === 'in_progress' && <path d={`M0,${-(r - 1)} A${r - 1},${r - 1} 0 0 1 0,${r - 1} Z`} fill={c} />}
          {badge.done && <path d={`M${-r * 0.45},0 L${-r * 0.1},${r * 0.35} L${r * 0.5},${-r * 0.35}`} fill="none" stroke="#fff" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />}
          {badge.status === 'blocked' && <line x1={-r * 0.45} x2={r * 0.45} stroke={c} strokeWidth={1.8} strokeLinecap="round" />}
          {badge.status === 'cancelled' && <path d={`M${-r * 0.4},${-r * 0.4} L${r * 0.4},${r * 0.4} M${r * 0.4},${-r * 0.4} L${-r * 0.4},${r * 0.4}`} stroke={c} strokeWidth={1.6} strokeLinecap="round" />}
        </g>
      )
    }
    case 'priority':
      return (
        <g transform={`translate(${x + r},${y + r})`}>
          <circle r={r - 0.5} fill={PRIORITY_COLORS[Math.min(badge.value, 5) - 1]} />
          <text textAnchor="middle" y={r * 0.38} fontSize={size * 0.62} fontWeight={700} fill="#fff" fontFamily="Inter Variable, system-ui">
            {badge.value}
          </text>
        </g>
      )
    case 'people':
      return icon(ICON_PATHS.person, badge.count)
    case 'links':
      return icon(ICON_PATHS.link, badge.count)
    case 'attachments':
      return icon(ICON_PATHS.paperclip, badge.count)
  }
}
