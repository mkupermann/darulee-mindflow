import de from './de.json'
import en from './en.json'
import { shortcutLabel } from '../shortcutLabel'

export type Locale = 'de' | 'en'
export type MessageKey = keyof typeof en

const catalogs: Record<Locale, Record<MessageKey, string>> = { de, en }

export function detectLocale(language: string = navigator.language): Locale {
  return language.toLowerCase().startsWith('de') ? 'de' : 'en'
}

export function translate(locale: Locale, key: MessageKey): string {
  return catalogs[locale][key] ?? catalogs.en[key]
}

export const LANGUAGE_KEY = 'language'

/** The language chosen in the app, if any; otherwise the system decides. */
export function storedLanguage(): Locale | null {
  try {
    const v = typeof localStorage === 'undefined' ? null : localStorage.getItem(LANGUAGE_KEY)
    return v === 'de' || v === 'en' ? v : null
  } catch {
    return null
  }
}

export const locale: Locale = typeof navigator === 'undefined' ? 'en' : (storedLanguage() ?? detectLocale())

/** Translates in the detected UI language. Dynamic keys must exist in en.json. */
export const t = (key: MessageKey | string): string => shortcutLabel(translate(locale, key as MessageKey) ?? key)
