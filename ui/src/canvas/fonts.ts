import '@fontsource-variable/caveat'
import '@fontsource-variable/inter'
import '@fontsource-variable/jetbrains-mono'
import '@fontsource-variable/source-serif-4'

/** CSS font stacks for the bundled families (names as stored in documents). */
const STACKS: Record<string, string> = {
  Inter: '"Inter Variable", Inter, system-ui, sans-serif',
  'Source Serif 4': '"Source Serif 4 Variable", "Source Serif 4", Georgia, serif',
  'JetBrains Mono': '"JetBrains Mono Variable", "JetBrains Mono", ui-monospace, monospace',
  Caveat: '"Caveat Variable", Caveat, cursive',
}

export function fontStack(family: string): string {
  return STACKS[family] ?? `"${family}", ${STACKS.Inter}`
}

export function cssFont(family: string, size: number, weight: number, italic: boolean): string {
  return `${italic ? 'italic ' : ''}${weight} ${size}px ${fontStack(family)}`
}
