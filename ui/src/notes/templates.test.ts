import { describe, expect, it } from 'vitest'
import de from '../i18n/de.json'
import en from '../i18n/en.json'
import { NOTE_TEMPLATES, newNoteFrom, templateDate } from './templates'

describe('templates for a new note', () => {
  it('offers the eight kinds, the blank one first', () => {
    expect([...NOTE_TEMPLATES]).toEqual(['blank', 'meeting', 'planning', 'prompt', 'skill', 'risk', 'idea', 'tasks'])
  })

  it('has a name in both languages and, but for the blank one, a text of its own in each', () => {
    const names = (catalog: Record<string, string>) => NOTE_TEMPLATES.map((id) => catalog[`notes.template.${id}`])
    for (const name of [...names(de), ...names(en)]) expect(name?.trim()).toBeTruthy()
    for (const id of NOTE_TEMPLATES.filter((x) => x !== 'blank')) {
      const [d, e] = [(de as Record<string, string>)[`notes.template.${id}.body`], (en as Record<string, string>)[`notes.template.${id}.body`]]
      expect(d.length).toBeGreaterThan(80)
      expect(e.length).toBeGreaterThan(80)
      expect(d).not.toBe(e)
      // Sections to fill in, and the same number of them in both languages.
      expect(d.match(/^## /gm)?.length).toBeGreaterThanOrEqual(3)
      expect(d.match(/^## /gm)?.length).toBe(e.match(/^## /gm)?.length)
    }
    expect((de as Record<string, string>)['notes.template.blank.body']).toBeUndefined()
  })

  it('writes the German names the way they were asked for', () => {
    const names = NOTE_TEMPLATES.map((id) => (de as Record<string, string>)[`notes.template.${id}`])
    expect(names).toEqual(['Leer', 'Besprechungsnotiz', 'Planungsnotiz', 'Prompt-Notiz', 'Skill-Notiz', 'Risiko-Notiz', 'Ideen-Notiz', 'Aufgaben-Notiz'])
  })

  it('makes name and text of the new note, with the date of the day', () => {
    const day = new Date(2026, 11, 5)
    expect(templateDate(day, 'de')).toBe('05.12.2026')
    expect(templateDate(day, 'en')).toBe('2026-12-05')
    const meeting = newNoteFrom('meeting', day, 'de')
    expect(meeting.name).toBe('Besprechungsnotiz')
    expect(meeting.content).toContain('**Datum:** 05.12.2026')
    expect(meeting.content).toContain('## Entscheidungen')
    expect(meeting.content).not.toContain('{date}')
    expect(newNoteFrom('meeting', day, 'en')).toMatchObject({ name: 'Meeting note' })
    expect(newNoteFrom('meeting', day, 'en').content).toContain('**Date:** 2026-12-05')
    // The blank note is as before: the usual name, no text.
    expect(newNoteFrom('blank', day, 'de')).toEqual({ name: 'Neue Notiz', content: '' })
    for (const id of NOTE_TEMPLATES) for (const lang of ['de', 'en'] as const) expect(newNoteFrom(id, day, lang).content).not.toMatch(/\{\w+\}/)
  })
})
