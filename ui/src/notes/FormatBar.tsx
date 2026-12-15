// The format bar of a note: one button per format, in groups. It never takes
// the focus from the text with the mouse, so the marked words stay marked.

import type { MessageKey } from '../i18n'
import { FORMATS, type FormatKind } from './format'

interface Props {
  onFormat: (kind: FormatKind) => void
  t: (key: MessageKey) => string
  className?: string
}

const SHORTCUT: Partial<Record<FormatKind, string>> = { bold: '⌘B', italic: '⌘I' }

export function FormatBar({ onFormat, t, className }: Props) {
  return (
    <div className={`format-bar ${className ?? ''}`} role="toolbar" aria-label={t('noteFormat.label')}>
      {FORMATS.map((group, g) => (
        <div key={g} className="format-group" role="group">
          {group.map(({ kind, label }) => {
            const name = t(`noteFormat.${kind}`)
            return (
              <button
                key={kind}
                type="button"
                className={`format-btn f-${kind}`}
                title={SHORTCUT[kind] ? `${name} (${SHORTCUT[kind]})` : name}
                aria-label={name}
                // Keep the focus and the selection in the text.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onFormat(kind)}
              >
                {label}
              </button>
            )
          })}
        </div>
      ))}
    </div>
  )
}
