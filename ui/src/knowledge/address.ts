/**
 * A full address for what was typed, or null when it is neither a web
 * address, an e-mail address nor an address with a scheme (file:, tel:, …).
 */
export function linkAddress(input: string): string | null {
  const u = input.trim()
  if (!u || /\s/.test(u)) return null
  if (isEmail(u)) return `mailto:${u}`
  // A host, with or without port and path ("beispiel.de:8080/x" is no scheme).
  if (/^[^/@:]+\.[^/.@:]{2,}(:\d+)?(\/.*)?$/.test(u) || /^localhost(:\d+)?(\/.*)?$/.test(u)) return `https://${u}`
  return /^[a-z][a-z0-9+-]*:\S+$/i.test(u) ? u : null
}

// No slash or colon: a web address may carry an @ in its path (Teams message links do).
export const isEmail = (value: string) => /^[^\s@/:]+@[^\s@/:]+\.[^\s@/:]{2,}$/.test(value)
