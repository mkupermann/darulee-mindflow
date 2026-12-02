import { api } from '../api'
import { cssFont } from '../canvas/fonts'
import type { MeasureFn } from '../canvas/text'
import { esc, paperSize, textEl, wrap, type Page } from '../export/pages'
import type { Grade } from '../generated/Grade'
import type { Study } from '../generated/Study'
import type { StudyCard } from '../generated/StudyCard'
import { locale } from '../i18n'

/** Today as `YYYY-MM-DD` in local time. */
export function today(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`
}

export const learn = {
  cards: (scope: { sheet?: string; node?: string } = {}) => api.call<Study>('study_cards', { today: today(), locale, sheet: scope.sheet ?? null, node: scope.node ?? null }),
  rate: (card: StudyCard, grade: Grade) => api.rate({ sheet: card.sheet, node: card.node, card: card.card, grade, today: today() }),
  exportAnki: (path: string, scope: { sheet?: string; node?: string } = {}) =>
    api.call<{ cards: number }>('study_export', { path, today: today(), locale, sheet: scope.sheet ?? null, node: scope.node ?? null }),
}

/** New cards asked per session, so a big map does not swamp the first day. */
export const NEW_PER_SESSION = 20

/**
 * The cards of one session: everything due (longest overdue first), then
 * new cards up to the limit. With `mixed` the order is shuffled, which
 * interleaves branches.
 */
export function sessionCards(cards: StudyCard[], mixed: boolean, random: () => number = Math.random): StudyCard[] {
  const due = cards.filter((c) => c.status === 'due').sort((a, b) => (a.review?.due ?? '').localeCompare(b.review?.due ?? ''))
  const fresh = cards.filter((c) => c.status === 'new').slice(0, NEW_PER_SESSION)
  const all = [...due, ...fresh]
  if (!mixed) return all
  for (let i = all.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[all[i], all[j]] = [all[j], all[i]]
  }
  return all
}

export function counts(cards: StudyCard[]) {
  return {
    due: cards.filter((c) => c.status === 'due').length,
    fresh: cards.filter((c) => c.status === 'new').length,
    later: cards.filter((c) => c.status === 'later').length,
  }
}

/** Cards to print, cut and fold: question on the left half, answer on the right. */
export function cardPages(cards: StudyCard[], measure: MeasureFn, perPage = 4): Page[] {
  const { w, h } = paperSize('a4', 'portrait', false)
  const m = 28
  const rowH = (h - 2 * m) / perPage
  const half = (w - 2 * m) / 2
  const pad = 12
  const pages: Page[] = []
  const block = (text: string, x: number, top: number, size: number, weight: number) => {
    const font = cssFont('Inter', size, weight, false)
    const lh = size * 1.35
    const lines = text.split('\n').flatMap((l) => (l.trim() ? wrap(l, half - 2 * pad, font, measure) : ['']))
    const max = Math.floor((rowH - 2 * pad - 14) / lh)
    const shown = lines.length > max ? [...lines.slice(0, max - 1), '…'] : lines
    return shown.map((l, i) => textEl(x + pad, top + pad + 14 + (i + 1) * lh - lh * 0.25, l, size, { weight })).join('')
  }
  for (let i = 0; i < cards.length; i += perPage) {
    let body = `<line x1="${w / 2}" y1="${m}" x2="${w / 2}" y2="${h - m}" stroke="#8c959f" stroke-width="0.5" stroke-dasharray="1 3"/>`
    cards.slice(i, i + perPage).forEach((c, r) => {
      const top = m + r * rowH
      body += `<rect x="${m}" y="${top.toFixed(2)}" width="${(w - 2 * m).toFixed(2)}" height="${rowH.toFixed(2)}" fill="none" stroke="#8c959f" stroke-width="0.5" stroke-dasharray="4 3"/>`
      body += textEl(m + pad, top + pad + 4, c.path, 7.5, { fill: '#8c959f' })
      body += block(c.front, m, top, 11.5, 600)
      body += block(c.back, m + half, top, 10.5, 400)
    })
    pages.push({ w, h, body })
  }
  return pages
}

export { esc }
