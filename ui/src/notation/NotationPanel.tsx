import { useState } from 'react'
import { Select } from '../format/controls'
import type { ElementInfo } from '../generated/ElementInfo'
import type { NotationCatalog } from '../generated/NotationCatalog'
import type { Problem } from '../generated/Problem'
import type { Sheet } from '../generated/Sheet'
import { locale, t } from '../i18n'
import { labelOf, notationOf } from './notation'

interface Props {
  sheet: Sheet
  catalog: NotationCatalog
  selectedNode: string | null
  selectedEdge: string | null
  problems: Problem[]
  onAdd: (info: ElementInfo) => void
  onNodeKind: (node: string, info: ElementInfo) => void
  onEdgeKind: (edge: string, kind: string) => void
  onShowProblem: (p: Problem) => void
}

/** Palette of the sheet's notation, type of the selection, and rule hints. */
export function NotationPanel({ sheet, catalog, selectedNode, selectedEdge, problems, onAdd, onNodeKind, onEdgeKind, onShowProblem }: Props) {
  const notation = notationOf(sheet)
  const [filter, setFilter] = useState('')
  const [open, setOpen] = useState(true)
  if (!notation) return null
  const elements = catalog.elements.filter((e) => e.notation === notation)
  const relations = catalog.relations.filter((r) => r.notation === notation)
  const q = filter.trim().toLowerCase()
  const shown = q ? elements.filter((e) => labelOf(e).toLowerCase().includes(q) || e.kind.toLowerCase().includes(q)) : elements
  const groups = [...new Set(shown.map((e) => e.group))]
  const node = selectedNode ? sheet.nodes[selectedNode] : undefined
  const edge = selectedEdge ? sheet.edges[selectedEdge] : undefined

  return (
    <aside className={`notation-panel overlay ${open ? '' : 'closed'}`} aria-label={t('notation.palette')} onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()}>
      <header>
        <button className="mini" aria-expanded={open} onClick={() => setOpen(!open)} title={t('notation.palette')}>
          {notation === 'bpmn' ? 'BPMN' : 'ArchiMate'} {open ? '▾' : '▸'}
        </button>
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
          {node?.kind && (
            <label className="notation-kind">
              <span>{t('notation.type')}</span>
              <Select<string>
                label={t('notation.type')}
                value={node.kind}
                options={elements.map((e) => ({ value: e.kind, label: labelOf(e) }))}
                onChange={(k) => {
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
                    <button key={e.kind} className="notation-item" onClick={() => onAdd(e)} title={t('notation.addHint')}>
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
                <button key={i} className="notation-problem" onClick={() => onShowProblem(p)}>
                  {locale === 'de' ? p.message_de : p.message_en}
                </button>
              ))}
            </section>
          )}
        </>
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
  return (
    <svg width={18} height={14} viewBox="0 0 18 14" aria-hidden>
      {s.shape === 'ellipse' ? (
        <circle cx={9} cy={7} r={5.5} {...common} />
      ) : s.shape === 'diamond' ? (
        <path d="M9,1 L15,7 L9,13 L3,7 Z" {...common} />
      ) : (
        <rect x={1.5} y={2} width={15} height={10} rx={Math.min(4, (s.border_radius ?? 0) / 3)} {...common} />
      )}
    </svg>
  )
}
