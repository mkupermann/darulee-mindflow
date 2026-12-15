import { memo, type ReactNode } from 'react'
import { t } from '../i18n'
import { assetUrl } from '../api'
import { NotationMarks } from './NotationMarks'
import { StrokeView } from './StrokeLayer'
import type { Page } from '../generated/Page'
import type { Stroke } from '../generated/Stroke'
import type { Mastery } from '../generated/Mastery'

/** New, shaky, learning, solid: grey, red, amber, green. */
const MASTERY_COLORS: Record<Mastery, string> = { new: '#adb5bd', shaky: '#e03131', learning: '#f59f00', solid: '#2f9e44' }
import { alpha, css, dashArray } from './color'
import { fontStack } from './fonts'
import { ICON_PATHS } from './iconPaths'
import { BADGE_GAP, isBanded, textBox, type Badge, type Full, type SceneNode, resizable } from './scene'
import { paint } from './paint'
import { OUTLINELESS, shapePath } from './shapes'

const PRIORITY_COLORS = ['#e03131', '#f76707', '#f59f00', '#74b816', '#868e96']

interface Props {
  n: SceneNode
  /** Screen position of the shape's top-left corner. */
  sx: number
  sy: number
  zoom: number
  selected: boolean
  dropTarget: boolean
  hovered: boolean
  /** Which side children grow to, for the collapse toggle. */
  childSide: number
  editing: boolean
  /** Drawn faintly because it does not match the active filter. */
  dimmed: boolean
  /** Placed by hand in an automatic layout. */
  pinned: boolean
  /** A rule hint refers to this element. */
  /** Rule hint for this element, if any. */
  problem?: string
  /** How well the topic is known (learning). */
  mastery?: Mastery
  /** Position changes may be animated (not while exporting). */
  glide?: boolean
  /** Sheet background colour, used for the gap of double borders. */
  sheetColor: string
  /** Handwriting to show (origins relative to the centre), with what the eraser is about to take. */
  ink?: { strokes: Stroke[]; faded: ReadonlySet<string> }
}

/** Drop shadow and glow as one SVG filter. */
function effects(style: Full, id: string, defs: ReactNode[]): string | undefined {
  if (!style.shadow && !style.glow) return undefined
  defs.push(
    <filter key={id} id={id} x="-50%" y="-50%" width="200%" height="200%">
      {style.glow && <feDropShadow dx={0} dy={0} stdDeviation={style.glow_blur / 2} floodColor={css(style.glow_color)} />}
      {style.shadow && (
        <feDropShadow
          dx={style.shadow_offset_x}
          dy={style.shadow_offset_y}
          stdDeviation={style.shadow_blur / 2}
          floodColor={css(style.shadow_color)}
        />
      )}
    </filter>,
  )
  return `url(#${id})`
}

/**
 * One topic, drawn in world units inside a translate+scale group so all
 * numbers inside stay small and the drawing is resolution independent.
 */
export const NodeView = memo(function NodeView({ n, sx, sy, zoom, selected, dropTarget, hovered, childSide, editing, dimmed, pinned, problem, glide, mastery, sheetColor, ink }: Props) {
  const { style: s, w, h } = n
  const key = n.id.replace(/[^a-zA-Z0-9]/g, '')
  const defs: ReactNode[] = []
  const outline = shapePath(s.shape, w, h, s.border_radius)
  const hasOutline = !OUTLINELESS.includes(s.shape)
  const fill = hasOutline || s.shape === 'underline' ? paint(s.fill, `f${key}`, defs) : 'none'
  const filter = effects(s, `e${key}`, defs)
  const inv = 1 / zoom
  const bw = s.border_width
  const dash = dashArray(s.border_dash, bw)
  const showText = s.font_size * zoom >= 4

  // Content block (inside the shape, or the outside label box).
  const { box, left: textLeft, top: textTop, areaW: textAreaW, rowMid, image, table: tableAt } = textBox(n)
  const bs = n.badgeSize
  const badgeY = rowMid - bs / 2
  // Neutral badges follow the text colour, so they stay readable on any theme.
  // White only on a fill that is really dark: a dark colour laid on thinly (alpha) is a pale fill.
  const badgeColor = s.fill.type === 'solid' && luminance(s.fill.color) < 0.45 && s.fill_opacity * alpha(s.fill.color) > 0.5 ? '#ffffff' : css(s.text_color)

  return (
    <g
      transform={`translate(${sx},${sy}) scale(${zoom})`}
      // The same transform as CSS, so a re-arrangement can glide (CSS cannot animate the attribute).
      style={glide ? { transform: `translate(${sx}px,${sy}px) scale(${zoom})` } : undefined}
      data-node={n.id}
      className="node"
      opacity={dimmed ? 0.22 : undefined}
    >
      {defs.length > 0 && <defs>{defs}</defs>}
      <g filter={filter}>
        <path
          d={outline}
          fill={fill}
          fillOpacity={s.fill_opacity}
          stroke={hasOutline && bw > 0 ? css(s.border_color) : 'none'}
          strokeWidth={s.border_double ? bw * 3 : bw}
          strokeDasharray={s.border_double ? undefined : dash}
          strokeLinecap={s.border_dash === 'dotted' ? 'round' : 'butt'}
          strokeLinejoin="round"
          pointerEvents="all"
        />
        {hasOutline && s.border_double && bw > 0 && (
          <path d={outline} fill="none" stroke={fill === 'none' ? css(sheetColor) : fill} strokeWidth={bw} />
        )}
        {s.shape === 'underline' && bw > 0 && (
          <line x1={0} y1={h} x2={w} y2={h} stroke={css(s.border_color)} strokeWidth={bw} strokeDasharray={dash} strokeLinecap="round" />
        )}
      </g>
      {n.node.page && <PageLines page={n.node.page} w={w} h={h} id={`pg${key}`} zoom={zoom} />}
      {n.node.page && (
        // A grip along the top edge: moves the page, also while writing on it.
        <g data-grip={n.id} className="page-grip" style={{ cursor: 'grab' }}>
          <rect x={0} y={0} width={w} height={18 * inv} fill="transparent" />
          <rect x={w / 2 - 22 * inv} y={6 * inv} width={44 * inv} height={5 * inv} rx={2.5 * inv} fill="#c9c4b8" />
        </g>
      )}
      <NotationMarks n={n} ink={css(s.border_width > 0 ? s.border_color : s.text_color)} paper={fill === 'none' || s.fill_opacity === 0 ? css(sheetColor) : s.fill.type === 'solid' ? css(s.fill.color) : '#ffffff'} />
      {n.label && <rect x={n.label.x} y={n.label.y} width={n.label.w} height={n.label.h} fill="transparent" />}

      {image && (
        <image
          href={assetUrl(n.image!.asset)}
          x={image.x}
          y={image.y}
          width={image.w}
          height={image.h}
          preserveAspectRatio="xMidYMid meet"
          data-picture={n.id}
          className="topic-picture"
        />
      )}

      {n.table && tableAt && (
        <g data-table={n.id} transform={`translate(${tableAt.x},${tableAt.y})`} style={{ cursor: 'cell' }}>
          <rect width={n.table.w} height={n.table.h} fill={css(sheetColor)} fillOpacity={0.92} stroke={css(s.text_color)} strokeOpacity={0.55} strokeWidth={1} />
          {n.table.header && <rect width={n.table.w} height={n.table.heights[0]} fill={css(s.text_color)} fillOpacity={0.1} />}
          {n.table.rows.slice(1).map((_, i) => (
            <line key={`r${i}`} x1={0} x2={n.table!.w} y1={n.table!.tops[i + 1]} y2={n.table!.tops[i + 1]} stroke={css(s.text_color)} strokeOpacity={i === 0 && n.table!.header ? 0.55 : 0.25} strokeWidth={1} />
          ))}
          {n.table.columns.slice(1).map((_, c) => {
            const x = n.table!.columns.slice(0, c + 1).reduce((a, b) => a + b, 0)
            return <line key={`c${c}`} y1={0} y2={n.table!.h} x1={x} x2={x} stroke={css(s.text_color)} strokeOpacity={0.25} strokeWidth={1} />
          })}
          {n.table.rows.map((row, r) =>
            row.map((_, c) => (
              <rect
                key={`h${r}-${c}`}
                data-cell={`${r}|${c}`}
                x={n.table!.columns.slice(0, c).reduce((a, b) => a + b, 0)}
                y={n.table!.tops[r]}
                width={n.table!.columns[c]}
                height={n.table!.heights[r]}
                fill="transparent"
              />
            )),
          )}
          {showText &&
            n.table.rows.map((row, r) =>
              row.map((cell, c) =>
                cell.some(Boolean) ? (
                  <text
                    key={`${r}-${c}`}
                    x={n.table!.columns.slice(0, c).reduce((a, b) => a + b, 0) + 8}
                    // First line where a single-line row has it; further lines below.
                    y={n.table!.tops[r] + n.table!.rowH / 2 + n.table!.fontSize * 0.36}
                    fontSize={n.table!.fontSize}
                    fontFamily={fontStack(s.font_family)}
                    fontWeight={n.table!.header && r === 0 ? 650 : 400}
                    fill={luminance(sheetColor) < 0.45 ? '#ffffff' : '#1d2025'}
                    pointerEvents="none"
                  >
                    {cell.length === 1
                      ? cell[0]
                      : cell.map((line, k) => (
                          <tspan key={k} x={n.table!.columns.slice(0, c).reduce((a, b) => a + b, 0) + 8} dy={k === 0 ? 0 : n.table!.lineH}>
                            {line}
                          </tspan>
                        ))}
                  </text>
                ) : null,
              ),
            )}
        </g>
      )}

      {showText && !editing && s.icon && (
        <text
          x={box.x + s.padding_x}
          y={rowMid + s.font_size * 0.36}
          fontSize={s.font_size}
          fontFamily={fontStack(s.font_family)}
        >
          {s.icon}
        </text>
      )}

      {showText && !editing && !isBanded(n.node.kind) && (
        <g opacity={n.node.task && (n.node.task.status === 'done' || n.node.task.status === 'cancelled') ? 0.55 : undefined}>
          <TextBlock n={n} left={textLeft} top={textTop} areaW={textAreaW} />
        </g>
      )}
      {!showText && (
        <rect
          x={textLeft}
          y={rowMid - s.font_size * 0.3}
          width={Math.max(4, n.text.width)}
          height={s.font_size * 0.6}
          rx={s.font_size * 0.3}
          fill={css(s.text_color)}
          opacity={0.35}
        />
      )}

      {ink && ink.strokes.length > 0 && (
        <g className="node-ink" transform={`translate(${w / 2},${h / 2})`} pointerEvents="none">
          {ink.strokes.map((st) => (
            <StrokeView key={st.id} stroke={st} dx={st.origin.x} dy={st.origin.y} faded={ink.faded.has(st.id)} selected={false} zoom={zoom} />
          ))}
        </g>
      )}

      {showText &&
        n.prefix.map((b, i) => (
          <BadgeView key={`p${i}`} badge={b} x={box.x + s.padding_x + n.iconWidth + i * (bs + BADGE_GAP)} y={badgeY} size={bs} neutral={badgeColor} />
        ))}
      {showText &&
        n.suffix.map((b, i) => (
          <BadgeView
            key={`s${i}`}
            badge={b}
            x={box.x + box.w - s.padding_x - (n.suffix.length - i) * (bs + BADGE_GAP) + BADGE_GAP}
            y={badgeY}
            size={bs}
            neutral={badgeColor}
          />
        ))}

      {mastery && (
        <g transform={`translate(0,${h}) scale(${inv})`} className={`mastery-mark ${mastery}`} aria-hidden="true">
          <circle r={5.5} fill={MASTERY_COLORS[mastery]} stroke="#fff" strokeWidth={1.5} />
        </g>
      )}
      {problem && (
        <g transform={`translate(${w},0) scale(${inv})`} className="problem-mark" role="img" aria-label={problem}>
          <title>{problem}</title>
          <path d="M0,-9 L9,7 H-9 Z" fill="#f59f00" stroke="#fff" strokeWidth={1.5} strokeLinejoin="round" />
          <path d="M0,-3 V2 M0,4.4 V4.6" stroke="#fff" strokeWidth={1.8} strokeLinecap="round" />
        </g>
      )}
      {(selected || !!n.node.page) && resizable(n.node) && (zoom >= 0.3 || n.node.attachments.length > 0 || !!n.node.page) && (
        <g data-resize={n.id} className="resize-handle" style={{ cursor: 'nwse-resize' }}>
          {/* A larger invisible area makes the small handle easy to catch. */}
          <rect x={w - 11 * inv} y={h - 11 * inv} width={22 * inv} height={22 * inv} fill="transparent" />
          <rect x={w - 6 * inv} y={h - 6 * inv} width={12 * inv} height={12 * inv} rx={2 * inv} fill="var(--panel)" stroke="var(--selection)" strokeWidth={1.5 * inv} />
        </g>
      )}
      {pinned && (selected || hovered) && (
        <g transform={`translate(${w},0) scale(${inv})`} className="pin-mark" aria-hidden="true">
          <circle r={8} fill="var(--panel)" stroke="var(--muted)" strokeWidth={1} />
          <path d="M-2.5,-4 L2.5,-4 L1.5,0 L3,1.5 L-3,1.5 L-1.5,0 Z M0,1.5 L0,5" fill="var(--muted)" stroke="var(--muted)" strokeWidth={1} strokeLinejoin="round" />
        </g>
      )}

      {(selected || dropTarget) && (
        <rect
          x={-4 * inv}
          y={-4 * inv}
          width={w + 8 * inv}
          height={h + 8 * inv}
          rx={Math.min(s.border_radius, 12) + 4 * inv}
          fill="none"
          stroke="var(--selection)"
          strokeWidth={2 * inv}
          strokeDasharray={dropTarget ? `${6 * inv} ${4 * inv}` : undefined}
          className="selection-ring"
          pointerEvents="none"
        />
      )}

      {n.node.children.length > 0 && zoom >= 0.4 && (n.node.collapsed || hovered || selected) && (
        <g
          data-toggle={n.id}
          className="collapse-toggle"
          transform={`translate(${childSide > 0 ? w + 10 * inv : -10 * inv},${s.shape === 'underline' ? h : h / 2}) scale(${inv})`}
        >
          <circle r={n.node.collapsed ? 10 : 7} fill="var(--panel)" stroke="var(--muted)" strokeWidth={1.2} />
          {n.node.collapsed ? (
            <text textAnchor="middle" y={3.5} fontSize={10} fontWeight={600} fill="var(--fg)" fontFamily={fontStack('Inter')}>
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

/** Formatted text, line by line and run by run. */
function TextBlock({ n, left, top, areaW }: { n: SceneNode; left: number; top: number; areaW: number }) {
  const s = n.style
  const outline = s.text_outline_width > 0
  const bg = s.text_background
  const hasBg = !bg.endsWith('00')
  return (
    <g>
      {n.text.lines.map((line, i) => {
        const offset = s.text_align === 'center' ? (areaW - line.width) / 2 : s.text_align === 'right' ? areaW - line.width : 0
        const x0 = left + Math.max(0, offset)
        const y = top + i * n.lineHeight
        const baseline = y + n.lineHeight / 2 + s.font_size * 0.36
        let x = x0
        const parts = line.runs.map((run, j) => {
          const rx = x
          x += run.width
          const deco = [run.underline && 'underline', run.strike && 'line-through'].filter(Boolean).join(' ')
          return (
            <g key={j}>
              {run.highlight && <rect x={rx} y={y + 1} width={run.width} height={n.lineHeight - 2} rx={2} fill={css(run.highlight)} />}
              <text
                x={rx}
                y={baseline}
                fontFamily={fontStack(s.font_family)}
                fontSize={s.font_size}
                fontWeight={run.weight}
                fontStyle={run.italic ? 'italic' : undefined}
                textDecoration={deco || undefined}
                fill={css(run.color)}
                stroke={outline ? css(s.text_outline_color) : undefined}
                strokeWidth={outline ? s.text_outline_width * 2 : undefined}
                paintOrder={outline ? 'stroke' : undefined}
                xmlSpace="preserve"
                style={{ whiteSpace: 'pre' }}
              >
                {run.text}
              </text>
            </g>
          )
        })
        return (
          <g key={i}>
            {hasBg && line.width > 0 && <rect x={x0 - 3} y={y} width={line.width + 6} height={n.lineHeight} rx={3} fill={css(bg)} />}
            {parts}
          </g>
        )
      })}
    </g>
  )
}

function luminance(color: string): number {
  const m = /^#([0-9a-f]{6})/i.exec(color)
  if (!m) return 1
  const v = parseInt(m[1], 16)
  return (0.299 * ((v >> 16) & 255) + 0.587 * ((v >> 8) & 255) + 0.114 * (v & 255)) / 255
}

/** Section of the topic details a badge leads to when clicked. */
const BADGE_SECTION: Partial<Record<Badge['kind'], string>> = {
  owners: 'owners',
  people: 'people',
  links: 'links',
  attachments: 'attachments',
  note: 'note',
  tags: 'tags',
  // The check mark is a switch (see Canvas); the ring and the priority lead to the task.
  task: 'check',
  subtasks: 'task',
  priority: 'task',
}

function BadgeView(props: { badge: Badge; x: number; y: number; size: number; neutral: string }) {
  return (
    <g data-badge={BADGE_SECTION[props.badge.kind]} className="badge" style={props.badge.kind === 'task' ? { cursor: 'pointer' } : undefined}>
      {props.badge.kind === 'note' && <title>{props.badge.preview}</title>}
      {props.badge.kind === 'task' && <title>{t(props.badge.done ? 'tasks.reopen' : 'tasks.complete')}</title>}
      <rect x={props.x - 2} y={props.y - 2} width={props.size + 4} height={props.size + 4} fill="transparent" />
      <BadgeGlyph {...props} />
    </g>
  )
}

function BadgeGlyph({ badge, x, y, size, neutral }: { badge: Badge; x: number; y: number; size: number; neutral: string }) {
  const r = size / 2
  const stroke = neutral
  const icon = (path: string, count: number) => (
    <g transform={`translate(${x},${y})`}>
      <g transform={`scale(${size / 24})`}>
        <path d={path} fill="none" stroke={stroke} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      </g>
      {count > 1 && (
        <text x={size} y={size} fontSize={size * 0.5} fontWeight={600} fill={stroke} textAnchor="end" fontFamily={fontStack('Inter')}>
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
    case 'subtasks': {
      // A ring that fills with the share of subtasks done.
      const share = badge.total ? badge.done / badge.total : 0
      const rr = r - 1.5
      const end = share * 2 * Math.PI
      const arc = share >= 1 ? '' : `M0,${-rr} A${rr},${rr} 0 ${share > 0.5 ? 1 : 0} 1 ${Math.sin(end) * rr},${-Math.cos(end) * rr}`
      return (
        <g transform={`translate(${x + r},${y + r})`}>
          <title>{`${badge.done} / ${badge.total}`}</title>
          <circle r={rr} fill="none" stroke={stroke} strokeOpacity={0.3} strokeWidth={2.4} />
          {share >= 1 ? <circle r={rr} fill="none" stroke="#2f9e44" strokeWidth={2.4} /> : share > 0 && <path d={arc} fill="none" stroke="#2f9e44" strokeWidth={2.4} strokeLinecap="round" />}
        </g>
      )
    }
    case 'cards':
      // The number of cards in a board column, in a quiet ring.
      return (
        <g transform={`translate(${x + r},${y + r})`}>
          <title>{`${badge.count} ${t(badge.count === 1 ? 'kanban.card' : 'kanban.cards')}`}</title>
          <circle r={r - 0.5} fill="none" stroke={stroke} strokeOpacity={0.45} strokeWidth={1.2} />
          <text textAnchor="middle" y={r * 0.36} fontSize={size * (badge.count > 99 ? 0.42 : badge.count > 9 ? 0.54 : 0.62)} fontWeight={600} fill={stroke} fontFamily={fontStack('Inter')}>
            {badge.count > 99 ? '99+' : badge.count}
          </text>
        </g>
      )
    case 'priority':
      return (
        <g transform={`translate(${x + r},${y + r})`}>
          <circle r={r - 0.5} fill={PRIORITY_COLORS[Math.min(badge.value, 5) - 1]} />
          <text textAnchor="middle" y={r * 0.38} fontSize={size * 0.62} fontWeight={700} fill="#fff" fontFamily={fontStack('Inter')}>
            {badge.value}
          </text>
        </g>
      )
    case 'owners':
      return icon(ICON_PATHS.owner, badge.count)
    case 'people':
      return icon(ICON_PATHS.person, badge.count)
    case 'links':
      return icon(ICON_PATHS.link, badge.count)
    case 'attachments':
      return icon(ICON_PATHS.paperclip, badge.count)
    case 'note':
      return icon(ICON_PATHS.note, 1)
    case 'tags':
      return icon(ICON_PATHS.tag, badge.count)
  }
}

/**
 * The printed lines of a page, drawn inside the shape: ruled with a margin,
 * squared, dotted, or nothing. Light enough to write over, and thinner than
 * a pixel never.
 */
export function PageLines({ page, w, h, id, zoom }: { page: Page; w: number; h: number; id: string; zoom: number }) {
  const s = page.spacing
  // Lines closer than 3 px on screen would be a grey haze: left out when zoomed far out.
  if (page.lines === 'blank' || s * zoom < 3) return null
  const line = Math.max(0.6, 1 / zoom)
  const color = '#a9c4e2'
  const top = page.lines === 'ruled' ? s * 2 : 0
  return (
    <g pointerEvents="none" className="page-lines">
      <defs>
        <clipPath id={`${id}c`}>
          <rect x={0} y={top} width={w} height={Math.max(0, h - top)} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}c)`}>
        {page.lines === 'ruled' &&
          Array.from({ length: Math.max(0, Math.floor((h - top) / s)) }, (_, i) => <line key={i} x1={0} x2={w} y1={top + (i + 1) * s} y2={top + (i + 1) * s} stroke={color} strokeWidth={line} />)}
        {page.lines === 'squared' && (
          <>
            {Array.from({ length: Math.floor(w / s) }, (_, i) => <line key={`v${i}`} x1={(i + 1) * s} x2={(i + 1) * s} y1={0} y2={h} stroke={color} strokeWidth={line * 0.8} opacity={0.7} />)}
            {Array.from({ length: Math.floor(h / s) }, (_, i) => <line key={`h${i}`} x1={0} x2={w} y1={(i + 1) * s} y2={(i + 1) * s} stroke={color} strokeWidth={line * 0.8} opacity={0.7} />)}
          </>
        )}
        {page.lines === 'dotted' &&
          Array.from({ length: Math.floor(h / s) }, (_, j) =>
            Array.from({ length: Math.floor(w / s) }, (_, i) => <circle key={`${i}-${j}`} cx={(i + 1) * s} cy={(j + 1) * s} r={Math.max(0.8, 1.1 / zoom)} fill={color} />),
          )}
      </g>
      {page.lines === 'ruled' && <line x1={s * 2.5} x2={s * 2.5} y1={0} y2={h} stroke="#eba9a9" strokeWidth={line} />}
    </g>
  )
}
