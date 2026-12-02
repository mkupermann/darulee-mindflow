import de from './de.json'
import en from './en.json'

export type Locale = 'de' | 'en'
export type MessageKey = keyof typeof en

const catalogs: Record<Locale, Record<MessageKey, string>> = { de, en }

export function detectLocale(language: string = navigator.language): Locale {
  return language.toLowerCase().startsWith('de') ? 'de' : 'en'
}

export function translate(locale: Locale, key: MessageKey): string {
  return catalogs[locale][key] ?? catalogs.en[key]
}
