// What a new note can start from: blank, or a skeleton for a meeting, a plan,
// a prompt, a skill, a risk, an idea or a list of tasks. Names and texts are
// in the language files, so each language has its own wording.

import { locale, translate, type Locale, type MessageKey } from '../i18n'

export const NOTE_TEMPLATES = ['blank', 'meeting', 'planning', 'prompt', 'skill', 'risk', 'idea', 'tasks'] as const
export type NoteTemplate = (typeof NOTE_TEMPLATES)[number]

/** The day as written in a note: `05.12.2026` in German, `2026-12-05` otherwise. */
export function templateDate(date: Date, lang: Locale = locale): string {
  const p = (n: number) => String(n).padStart(2, '0')
  const [y, m, d] = [date.getFullYear(), p(date.getMonth() + 1), p(date.getDate())]
  return lang === 'de' ? `${d}.${m}.${y}` : `${y}-${m}-${d}`
}

export const templateName = (id: NoteTemplate, lang: Locale = locale) => translate(lang, `notes.template.${id}` as MessageKey)

/** Name and text of a new note from a template; the blank one has the usual name and no text. */
export function newNoteFrom(id: NoteTemplate, date: Date, lang: Locale = locale): { name: string; content: string } {
  if (id === 'blank') return { name: translate(lang, 'notes.untitled'), content: '' }
  const body = translate(lang, `notes.template.${id}.body` as MessageKey)
  return { name: templateName(id, lang), content: body.replaceAll('{date}', templateDate(date, lang)) }
}
