import { useRef, useState } from 'react'
import { KindMark } from '../canvas/NotationMarks'
import { Select } from '../format/controls'
import type { ElementInfo } from '../generated/ElementInfo'
import type { NotationCatalog } from '../generated/NotationCatalog'
import type { Problem } from '../generated/Problem'
import type { Sheet } from '../generated/Sheet'
import { locale, t } from '../i18n'
import { labelOf, notationOf, searchRank } from './notation'

interface Props {
  sheet: Sheet
  catalog: NotationCatalog
  selectedNode: string | null
  selectedEdge: string | null
  problems: Problem[]
  onAdd: (info: ElementInfo) => void
  /** Open from the start (asked for from the toolbar). */
  initialOpen?: boolean
  /** The palette was opened or closed. */
  onOpenChange?: (open: boolean) => void
  /** An element was dragged out of the palette and released at this point of the window. */
  onDrop: (info: ElementInfo, clientX: number, clientY: number) => void
  /** Gives a node a type; null makes it a plain topic again (mind maps only). */
  onNodeKind: (node: string, info: ElementInfo | null) => void
  onEdgeKind: (edge: string, kind: string) => void
  onShowProblem: (p: Problem) => void
}

/** Palette of the sheet's notation, type of the selection, and rule hints. */
export function NotationPanel({ sheet, catalog, selectedNode, selectedEdge, problems, onAdd, initialOpen, onOpenChange, onDrop, onNodeKind, onEdgeKind, onShowProblem }: Props) {
  // Diagram sheets have one notation. A mind map can use elements of both:
  // there the palette starts closed and offers the choice.
  const own = notationOf(sheet)
  const [chosen, setChosen] = useState<'bpmn' | 'archimate'>(() => (localStorage.getItem('mindmapNotation') === 'archimate' ? 'archimate' : 'bpmn'))
  const notation = own ?? chosen
  const [filter, setFilter] = useState('')
  const [open, setOpen] = useState(own !== null || !!initialOpen)
  // Dragging an element out of the palette: a ghost follows the pointer.
  const [ghost, setGhost] = useState<{ info: ElementInfo; x: number; y: number } | null>(null)
  const drag = useRef<{ info: ElementInfo; x: number; y: number; moved: boolean } | null>(null)
  const panel = useRef<HTMLElement>(null)
  const elements = catalog.elements.filter((e) => e.notation === notation)
  const relations = catalog.relations.filter((r) => r.notation === notation)
  const q = filter.trim().toLowerCase()
  // Best matches first; groups follow the order of their best element.
  const shown = q
    ? elements
        .map((e, i) => ({ e, i, rank: searchRank(e, q) }))
        .filter((x): x is { e: ElementInfo; i: number; rank: number } => x.rank !== null)
        .sort((a, b) => a.rank - b.rank || a.i - b.i)
        .map((x) => x.e)
    : elements
  const groups = [...new Set(shown.map((e) => e.group))]
  const node = selectedNode ? sheet.nodes[selectedNode] : undefined
  const edge = selectedEdge ? sheet.edges[selectedEdge] : undefined

  return (
    <aside ref={panel} className={`notation-panel overlay ${open ? '' : 'closed'}`} aria-label={t('notation.palette')} onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()}>
      <header>
        <button className="mini" aria-expanded={open} onClick={() => (setOpen(!open), onOpenChange?.(!open))} title={own ? t('notation.palette') : t('notation.paletteMindmap')}>
          {own ? (notation === 'bpmn' ? 'BPMN' : 'ArchiMate') : t('notation.palette')} {open ? '▾' : '▸'}
        </button>
        {!own && open && (
          <div className="segmented" role="radiogroup" aria-label={t('notation.which')}>
            {(['bpmn', 'archimate'] as const).map((n) => (
              <button
                key={n}
                role="radio"
                aria-checked={notation === n}
                className={notation === n ? 'on' : ''}
                onClick={() => {
                  localStorage.setItem('mindmapNotation', n)
                  setChosen(n)
                  setFilter('')
                }}
              >
                {n === 'bpmn' ? 'BPMN' : 'ArchiMate'}
              </button>
            ))}
          </div>
        )}
        {problems.length > 0 && (
          <span className="problem-count" title={t('notation.problems')}>
            ⚠ {problems.length}
          </span>
        )}
      </header>
      {open && (
        <>
          {edge && (
            <label className="notation-kind">
              <span>{t('notation.relation')}</span>
              <Select<string> label={t('notation.relation')} value={edge.kind ?? ''} options={relations.map((r) => ({ value: r.kind, label: labelOf(r) }))} onChange={(k) => onEdgeKind(edge.id, k)} />
            </label>
          )}
          {node && (node.kind || !own) && (
            <label className="notation-kind">
              <span>{t('notation.type')}</span>
              <Select<string>
                label={t('notation.type')}
                value={node.kind ?? ''}
                options={[
                  // On a mind map a topic may have no type, and may keep a type of the other notation.
                  ...(own ? [] : [{ value: '', label: t('notation.plainTopic') }]),
                  ...(node.kind && !elements.some((e) => e.kind === node.kind) ? catalog.elements.filter((e) => e.kind === node.kind).map((e) => ({ value: e.kind, label: labelOf(e) })) : []),
                  ...elements.map((e) => ({ value: e.kind, label: labelOf(e) })),
                ]}
                onChange={(k) => {
                  if (!k) return onNodeKind(node.id, null)
                  const info = elements.find((e) => e.kind === k)
                  if (info) onNodeKind(node.id, info)
                }}
              />
            </label>
          )}
          <input className="notation-filter" placeholder={t('notation.filter')} aria-label={t('notation.filter')} value={filter} onChange={(e) => setFilter(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
          <div className="notation-list">
            {groups.map((g) => (
              <section key={g}>
                <h4>{t(`notation.group.${g}`)}</h4>
                {shown
                  .filter((e) => e.group === g)
                  .map((e) => (
                    <button
                      key={e.kind}
                      className="notation-item"
                      title={own ? t('notation.addHint') : t('notation.addHintMindmap')}
                      onClick={(ev) => {
                        // A drag ends with a click on the same button; only a real click adds in place.
                        if (drag.current?.moved) ev.preventDefault()
                        else onAdd(e)
                        drag.current = null
                      }}
                      onPointerDown={(ev) => {
                        if (ev.button !== 0) return
                        drag.current = { info: e, x: ev.clientX, y: ev.clientY, moved: false }
                        ev.currentTarget.setPointerCapture(ev.pointerId)
                      }}
                      onPointerMove={(ev) => {
                        const d = drag.current
                        if (!d) return
                        if (!d.moved && Math.hypot(ev.clientX - d.x, ev.clientY - d.y) < 6) return
                        d.moved = true
                        setGhost({ info: d.info, x: ev.clientX, y: ev.clientY })
                      }}
                      onPointerUp={(ev) => {
                        const d = drag.current
                        setGhost(null)
                        if (!d?.moved) return
                        // Released over the palette itself: nothing happens.
                        const r = panel.current?.getBoundingClientRect()
                        const inside = r && ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom
                        if (!inside) onDrop(d.info, ev.clientX, ev.clientY)
                      }}
                      onPointerCancel={() => {
                        drag.current = null
                        setGhost(null)
                      }}
                    >
                      <Swatch info={e} />
                      {labelOf(e)}
                    </button>
                  ))}
              </section>
            ))}
            {shown.length === 0 && <p className="muted small">{t('notation.none')}</p>}
          </div>
          {problems.length > 0 && (
            <section className="notation-problems" aria-label={t('notation.problems')}>
              <h4>
                {t('notation.problems')} ({problems.length})
              </h4>
              {problems.map((p, i) => (
                <button key={i} className="notation-problem" title={t('notation.showProblem')} onClick={() => onShowProblem(p)}>
                  {locale === 'de' ? p.message_de : p.message_en}
                </button>
              ))}
            </section>
          )}
        </>
      )}
      {ghost && (
        <div className="notation-ghost" style={{ left: ghost.x, top: ghost.y }} aria-hidden>
          <Swatch info={ghost.info} />
          {labelOf(ghost.info)}
        </div>
      )}
    </aside>
  )
}

/** A tiny picture of the element's standard shape and colour. */
function Swatch({ info }: { info: ElementInfo }) {
  const s = info.style
  const fill = s.fill?.type === 'solid' && (s.fill_opacity ?? 1) > 0 ? s.fill.color.slice(0, 7) : 'none'
  const bw = Math.min(2.2, Math.max(1, (s.border_width ?? 1) * 0.7))
  const common = { fill, stroke: 'currentColor', strokeWidth: bw, strokeDasharray: s.border_dash === 'dashed' ? '2 2' : undefined }
  // The trigger of an event, the symbol of a gateway or the type of a task, as on the sheet.
  const mark = (x: number, y: number, size: number) => (
    <g transform={`translate(${x},${y}) scale(${size / 16})`}>
      <KindMark kind={info.kind} ink="currentColor" paper={fill === 'none' ? 'var(--panel)' : fill} />
    </g>
  )
  return (
    <svg width={24} height={20} viewBox="0 0 24 20" aria-hidden>
      {s.shape === 'ellipse' ? (
        <>
          <circle cx={12} cy={10} r={8.5} {...common} />
          {mark(7, 5, 10)}
        </>
      ) : s.shape === 'diamond' ? (
        <>
          <path d="M12,0.8 L21.2,10 L12,19.2 L2.8,10 Z" {...common} />
          {mark(8, 6, 8)}
        </>
      ) : (
        <>
          <rect x={1.5} y={2.5} width={21} height={15} rx={Math.min(4, (s.border_radius ?? 0) / 3)} {...common} />
          {info.kind.startsWith('bpmn.task.') && mark(3.5, 4.5, 8)}
        </>
      )}
    </svg>
  )
}
