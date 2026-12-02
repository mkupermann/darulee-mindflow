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
    expect(translate('de', 'sheet.default')).toBe('Blatt')
  })
})

describe('translation keys used in the code', () => {
  it('all exist', () => {
    const sources = import.meta.glob(['../**/*.ts', '../**/*.tsx', '!../**/*.test.ts'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>
    const missing = new Set<string>()
    const known = new Set(Object.keys(en))
    for (const [file, src] of Object.entries(sources)) {
      // Static keys: t('a.b')
      for (const m of src.matchAll(/\bt\('([a-zA-Z]+\.[a-zA-Z0-9_.]+)'\)/g)) if (!known.has(m[1])) missing.add(`${file}: ${m[1]}`)
      // Keys built from a prefix: t(`shape.${k}`) – the prefix must exist.
      for (const m of src.matchAll(/\bt\(`([a-zA-Z]+)\.\$\{/g)) {
        if (![...known].some((k) => k.startsWith(`${m[1]}.`))) missing.add(`${file}: ${m[1]}.*`)
      }
    }
    expect(Object.keys(sources).length).toBeGreaterThan(10)
    expect([...missing]).toEqual([])
  })
})
