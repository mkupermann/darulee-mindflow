import { describe, expect, it } from 'vitest'
import de from './de.json'
import en from './en.json'
import { detectLocale, translate } from './index'

describe('i18n', () => {
  it('has the same keys in every language', () => {
    expect(Object.keys(de).sort()).toEqual(Object.keys(en).sort())
  })

  it('detects German and falls back to English', () => {
    expect(detectLocale('de-DE')).toBe('de')
    expect(detectLocale('fr-FR')).toBe('en')
  })

  it('translates a key', () => {
    expect(translate('de', 'app.emptyCanvas')).toBe('Leere Zeichenfläche')
  })
})
