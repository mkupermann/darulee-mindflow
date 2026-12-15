// "Ask the AI" as a group for the context menus: a few ready questions and
// the way to an own one.

import type { MenuItem } from '../commands/CommandPalette'
import { t } from '../i18n'

export const AI_PRESETS = ['summarize', 'subtopics', 'gaps', 'tasks'] as const

/** `run` gets the question to send, or null to let the user type one. `forMap`: offer what adds topics. */
export function askItems(run: (question: string | null) => void, forMap = true): MenuItem {
  const presets = AI_PRESETS.filter((p) => forMap || p === 'summarize' || p === 'gaps')
  return {
    label: t('ai.ask'),
    icon: 'chat',
    run: () => {},
    children: [...presets.map((p) => ({ label: t(`ai.ask.${p}`), run: () => run(t(`ai.q.${p}`)) })), { label: t('ai.ask.own'), run: () => run(null) }],
  }
}
