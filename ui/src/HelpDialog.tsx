import { useRef } from 'react'
import { t } from './i18n'
import { shortcutLabel } from './shortcutLabel'
import { useDialogFocus } from './useDialogFocus'

/** Shortcut groups: [message key of the action, keys]. */
const GROUPS: [string, [string, string][]][] = [
  [
    'help.group.topics',
    [
      ['help.addChild', 'Tab'],
      ['help.addSibling', '↵'],
      ['help.edit', 'F2'],
      ['help.type', 'A–Z'],
      ['help.delete', '⌫'],
      ['help.collapse', '/'],
      ['help.navigate', '← ↑ → ↓'],
      ['help.connect', '⌘L'],
      ['help.frame', '⌘G'],
    ],
  ],
  [
    'help.group.clipboard',
    [
      ['clip.copy', '⌘C'],
      ['clip.cut', '⌘X'],
      ['clip.paste', '⌘V'],
      ['clip.duplicate', '⌘D'],
      ['help.copyFormat', '⌥⌘C'],
      ['help.pasteFormat', '⌥⌘V'],
      ['help.undo', '⌘Z'],
      ['help.redo', '⇧⌘Z'],
    ],
  ],
  [
    'help.group.view',
    [
      ['help.pan', 'help.panKeys'],
      ['help.zoom', '⌘+ / ⌘− / ⌘0'],
      ['help.fit', '⇧1'],
      ['help.outline', '⇧⌘O'],
      ['help.present', '⇧⌘P'],
      ['help.overview', '⇧⌘M'],
      ['help.sidebar', '⌘\\'],
      ['help.sheets', '⇧⌘] / ⇧⌘['],
      ['help.regions', 'F6'],
      ['help.backToMap', 'Esc'],
    ],
  ],
  [
    'help.group.document',
    [
      ['help.palette', '⌘K'],
      ['help.search', '⌘F'],
      ['help.quick', '⇧⌘K'],
      ['help.new', '⌘N'],
      ['help.openDoc', '⌘O'],
      ['help.save', '⌘S'],
      ['help.export', '⌘E'],
      ['help.notes', '⇧⌘N'],
      ['help.this', '?'],
    ],
  ],
]

/** First steps and all shortcuts on one page. */
export function HelpDialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useDialogFocus(ref)
  return (
    <div className="palette-backdrop" onPointerDown={onClose}>
      <div
        className="export-dialog help-dialog"
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={t('help.title')}
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.key === 'Escape' && onClose()}
      >
        <header>
          <h2>{t('help.title')}</h2>
        </header>
        <div className="help-body">
          <ul className="help-tips">
            <li>{t('welcome.tip1')}</li>
            <li>{t('welcome.tip2')}</li>
            <li>{t('welcome.tip3')}</li>
            <li>{t('help.tipBoard')}</li>
            <li>{t('help.tipCalendar')}</li>
            <li>{t('help.tipNoteTasks')}</li>
          </ul>
          <div className="help-groups">
            {GROUPS.map(([title, rows]) => (
              <section key={title}>
                <h3>{t(title)}</h3>
                <dl>
                  {rows.map(([label, keys]) => (
                    <div key={label}>
                      <dt>{t(label)}</dt>
                      <dd>
                        <kbd>{keys.startsWith('help.') ? t(keys) : shortcutLabel(keys)}</kbd>
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
        </div>
        <footer>
          <span className="spacer" />
          <button className="mini primary" autoFocus onClick={onClose}>
            {t('help.close')}
          </button>
        </footer>
      </div>
    </div>
  )
}
