import { useRef } from 'react'
import type { RecoveryEntry } from './generated/RecoveryEntry'
import { t } from './i18n'
import { useDialogFocus } from './useDialogFocus'

/** Offered at start when a previous session ended with unsaved changes. */
export function RecoveryDialog({ entries, onRecover, onDiscard, onClose }: { entries: RecoveryEntry[]; onRecover: (e: RecoveryEntry) => void; onDiscard: (e: RecoveryEntry) => void; onClose: () => void }) {
  const dialogRef = useRef<HTMLDivElement>(null)
  useDialogFocus(dialogRef)
  return (
    <div className="palette-backdrop">
      <div className="export-dialog mcp-dialog" ref={dialogRef} role="alertdialog" aria-label={t('recovery.title')}>
        <header>
          <h2>{t('recovery.title')}</h2>
        </header>
        <div className="mcp-body">
          <p className="small">{t('recovery.intro')}</p>
          <ul className="recovery-list">
            {entries.map((e) => (
              <li key={e.file}>
                <div>
                  <strong>{e.title || t('app.untitled')}</strong>
                  <div className="muted small">
                    {new Date(e.saved_ms).toLocaleString()}
                    {e.path ? ` · ${e.path}` : ` · ${t('recovery.neverSaved')}`}
                  </div>
                </div>
                <span className="spacer" />
                <button className="mini" onClick={() => onDiscard(e)}>
                  {t('recovery.discard')}
                </button>
                <button className="mini primary" onClick={() => onRecover(e)}>
                  {t('recovery.recover')}
                </button>
              </li>
            ))}
          </ul>
        </div>
        <footer>
          <span className="spacer" />
          <button className="mini" onClick={onClose}>
            {t('recovery.later')}
          </button>
        </footer>
      </div>
    </div>
  )
}
