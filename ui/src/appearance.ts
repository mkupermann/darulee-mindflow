/** Light or dark interface, independent of the document's colour scheme. */
export type Appearance = 'system' | 'light' | 'dark'

const KEY = 'appearance'

export function storedAppearance(): Appearance {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'light' || v === 'dark' ? v : 'system'
  } catch {
    return 'system'
  }
}

/** Applies the choice: the style sheet follows `data-theme`, or the system without it. */
export function applyAppearance(choice: Appearance = storedAppearance()) {
  const root = document.documentElement
  if (choice === 'system') root.removeAttribute('data-theme')
  else root.setAttribute('data-theme', choice)
}

export function setAppearance(choice: Appearance) {
  try {
    if (choice === 'system') localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, choice)
  } catch {
    // Without storage the choice lasts for this session.
  }
  applyAppearance(choice)
}
