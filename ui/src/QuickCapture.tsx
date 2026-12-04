import { useRef, useState } from 'react'
import { parseOutline } from './clipboard'
import { t } from './i18n'
import { shortcutLabel } from './shortcutLabel'
import { useDialogFocus } from './useDialogFocus'

interface Props {
  /** Text of the topic the new topics go below; null when they become free topics. */
  target: string | null
  onAdd: (text: string) => void
  onClose: () => void
}

/**
 * Quick capture: type thoughts line by line, or paste an indented list or
 * Markdown; every line becomes a topic, indentation becomes subtopics.
 */
export function QuickCapture({ target, onAdd, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [text, setText] = useState('')
  useDialogFocus(ref)
  const count = parseOutline(text).length
  const add = () => {
    if (!count) return
    onAdd(text)
    onClose()
  }
  return (
    <div className="palette-backdrop" onPointerDown={onClose}>
      <div
        className="export-dialog quick-capture"
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={t('quick.title')}
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onClose()
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) add()
        }}
      >
        <header>
          <h2>{t('quick.title')}</h2>
        </header>
        <div className="quick-body">
          <p className="muted small">{t('quick.intro')}</p>
          <textarea
            autoFocus
            aria-label={t('quick.title')}
            placeholder={t('quick.placeholder')}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              // Tab indents the line instead of leaving the field.
              if (e.key !== 'Tab') return
              e.preventDefault()
              const el = e.currentTarget
              const lineStart = el.value.lastIndexOf('\n', el.selectionStart - 1) + 1
              const at = el.selectionStart
              if (e.shiftKey) {
                if (el.value[lineStart] !== '\t') return
                setText(el.value.slice(0, lineStart) + el.value.slice(lineStart + 1))
                requestAnimationFrame(() => el.setSelectionRange(at - 1, at - 1))
              } else {
                setText(`${el.value.slice(0, lineStart)}\t${el.value.slice(lineStart)}`)
                requestAnimationFrame(() => el.setSelectionRange(at + 1, at + 1))
              }
            }}
          />
          <p className="small" role="status">
            {count ? `${count} ${count === 1 ? t('quick.one') : t('quick.many')} · ` : ''}
            {target ? `${t('quick.below')} ${t('quote.open')}${target}${t('quote.close')}` : t('quick.free')}
          </p>
        </div>
        <footer>
          <span className="spacer" />
          <button className="mini" onClick={onClose}>
            {t('quick.cancel')}
          </button>
          <button className="mini primary" disabled={!count} onClick={add}>
            {t('quick.add')} ({shortcutLabel('⌘↵')})
          </button>
        </footer>
      </div>
    </div>
  )
}
