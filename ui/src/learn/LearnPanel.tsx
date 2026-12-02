import { useState } from 'react'
import { newId } from '../api'
import type { Card } from '../generated/Card'
import type { Node } from '../generated/Node'
import type { Sheet } from '../generated/Sheet'
import type { Study } from '../generated/Study'
import { t } from '../i18n'
import type { KnowledgeCtx } from '../knowledge/context'
import { counts, NEW_PER_SESSION } from './learn'

export type LearnScope = 'all' | 'sheet' | 'branch'

interface Props {
  ctx: KnowledgeCtx
  sheet: Sheet
  focused: Node | null
  /** Cards of the chosen scope. */
  study: Study | null
  scope: LearnScope
  onScope: (s: LearnScope) => void
  mixed: boolean
  onMixed: (v: boolean) => void
  showMastery: boolean
  onShowMastery: (v: boolean) => void
  onStart: () => void
  onExportAnki: () => void
  onExportPdf: () => void
}

/** Whether the topic or one of its ancestors is marked as learning material. */
function studiedVia(sheet: Sheet, node: Node): Node | null {
  let cur: Node | undefined = node
  while (cur) {
    if (cur.study) return cur
    cur = cur.parent ? sheet.nodes[cur.parent] : undefined
  }
  return null
}

/** What is due, starting a session, and the cards of the selected topic. */
export function LearnPanel({ ctx, sheet, focused, study, scope, onScope, mixed, onMixed, showMastery, onShowMastery, onStart, onExportAnki, onExportPdf }: Props) {
  const [front, setFront] = useState('')
  const [back, setBack] = useState('')
  const c = counts(study?.cards ?? [])
  const startable = c.due + Math.min(c.fresh, NEW_PER_SESSION)
  const via = focused ? studiedVia(sheet, focused) : null
  const setCards = (node: Node, cards: Card[]) => ctx.exec({ type: 'set_cards', sheet: sheet.id, node: node.id, cards })
  const proposed = study?.proposed ?? []
  const decide = (p: (typeof proposed)[number], keep: boolean) => {
    const s = ctx.doc.sheets.find((x) => x.id === p.sheet)
    const n = s?.nodes[p.node]
    if (!s || !n) return
    const cards = keep ? n.cards.map((x) => (x.id === p.card.id ? { ...x, proposed: false } : x)) : n.cards.filter((x) => x.id !== p.card.id)
    ctx.exec({ type: 'set_cards', sheet: s.id, node: n.id, cards })
  }
  const add = () => {
    if (!focused || !front.trim()) return
    // A gap text needs no answer; a question does.
    if (!back.trim() && !/==[^=\n]+==/.test(front)) return
    setCards(focused, [...focused.cards, { id: newId(), front: front.trim(), back: back.trim(), proposed: false }])
    setFront('')
    setBack('')
  }

  return (
    <div className="details learn-panel">
      <section>
        <header>
          <h3>{t('learn.today')}</h3>
        </header>
        <p className="learn-counts" role="status">
          <strong>{c.due}</strong> {t('learn.due')} · <strong>{c.fresh}</strong> {t('learn.new')} · {c.later} {t('learn.later')}
        </p>
        <label className="export-row">
          <span>{t('learn.scope')}</span>
          <select aria-label={t('learn.scope')} value={scope} onChange={(e) => onScope(e.target.value as LearnScope)}>
            <option value="all">{t('learn.scope.all')}</option>
            <option value="sheet">{t('learn.scope.sheet')}</option>
            <option value="branch" disabled={!focused}>
              {t('learn.scope.branch')}
            </option>
          </select>
        </label>
        <label className="export-check">
          <input type="checkbox" checked={mixed} onChange={(e) => onMixed(e.target.checked)} />
          {t('learn.mixed')}
        </label>
        <button className="mini primary learn-start" disabled={!startable} onClick={onStart}>
          {startable ? t(startable === 1 ? 'learn.startOne' : 'learn.start').replace('{count}', String(startable)) : c.later ? t('learn.doneToday') : t('learn.nothing')}
        </button>
        {!study?.cards.length && <p className="muted small">{t('learn.howto')}</p>}
        <label className="export-check">
          <input type="checkbox" checked={showMastery} onChange={(e) => onShowMastery(e.target.checked)} />
          {t('learn.showMastery')}
        </label>
        {showMastery && (
          <p className="muted small learn-legend">
            {(['new', 'shaky', 'learning', 'solid'] as const).map((m) => (
              <span key={m}>
                <i className={`mastery-dot ${m}`} /> {t(`learn.mastery.${m}`)}
              </span>
            ))}
          </p>
        )}
      </section>

      {proposed.length > 0 && (
        <section data-section="proposed">
          <header>
            <h3>
              {t('learn.proposed')} ({proposed.length})
            </h3>
          </header>
          <p className="muted small">{t('learn.proposedHint')}</p>
          {proposed.map((p) => (
            <div key={p.card.id} className="learn-card">
              <small className="muted">{p.topic}</small>
              <div className="q">{p.card.front}</div>
              {p.card.back && <div className="a">{p.card.back}</div>}
              <div className="row">
                <button className="mini primary" onClick={() => decide(p, true)}>
                  {t('learn.accept')}
                </button>
                <button className="mini" onClick={() => decide(p, false)}>
                  {t('learn.discard')}
                </button>
              </div>
            </div>
          ))}
        </section>
      )}

      <section data-section="topic-cards">
        <header>
          <h3>{focused ? focused.text.split('\n')[0] || t('app.untitled') : t('learn.topic')}</h3>
        </header>
        {!focused ? (
          <p className="muted small">{t('learn.pickTopic')}</p>
        ) : (
          <>
            <label className="export-check">
              <input
                type="checkbox"
                checked={!!via}
                disabled={!!via && via.id !== focused.id}
                onChange={(e) => ctx.exec({ type: 'set_study', sheet: sheet.id, node: focused.id, study: e.target.checked })}
              />
              {t('learn.study')}
            </label>
            {via && via.id !== focused.id && <p className="muted small">{t('learn.studyVia').replace('{topic}', via.text.split('\n')[0])}</p>}
            {focused.cards
              .filter((x) => !x.proposed)
              .map((x) => (
                <div key={x.id} className="learn-card">
                  <div className="q">{x.front}</div>
                  {x.back && <div className="a">{x.back}</div>}
                  <button className="x" aria-label={`${t('details.remove')} ${x.front}`} onClick={() => setCards(focused, focused.cards.filter((y) => y.id !== x.id))}>
                    ×
                  </button>
                </div>
              ))}
            <textarea className="learn-input" rows={2} aria-label={t('learn.front')} placeholder={t('learn.frontHint')} value={front} onChange={(e) => setFront(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
            <textarea className="learn-input" rows={2} aria-label={t('learn.back')} placeholder={t('learn.backHint')} value={back} onChange={(e) => setBack(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
            <button className="mini" onClick={add} disabled={!front.trim() || (!back.trim() && !/==[^=\n]+==/.test(front))}>
              {t('learn.addCard')}
            </button>
            <p className="muted small">{t('learn.autoHint')}</p>
          </>
        )}
      </section>

      <section>
        <header>
          <h3>{t('learn.export')}</h3>
        </header>
        <div className="row">
          <button className="mini" disabled={!study?.cards.length} onClick={onExportAnki}>
            {t('learn.exportAnki')}
          </button>
          <button className="mini" disabled={!study?.cards.length} onClick={onExportPdf}>
            {t('learn.exportPdf')}
          </button>
        </div>
      </section>
    </div>
  )
}
