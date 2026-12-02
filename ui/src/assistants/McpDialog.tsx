import { useEffect, useState, useRef } from 'react'
import { Toggle } from '../format/controls'
import { t } from '../i18n'
import { useDialogFocus } from '../useDialogFocus'
import { mcpConfigure, mcpStatus, snippets, type McpStatus } from './mcp'

function Snippet({ title, hint, text }: { title: string; hint: string; text: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="mcp-snippet">
      <div className="mcp-snippet-head">
        <strong>{title}</strong>
        <button
          className="mini"
          onClick={() =>
            navigator.clipboard.writeText(text).then(() => {
              setCopied(true)
              setTimeout(() => setCopied(false), 1500)
            })
          }
        >
          {copied ? t('mcp.copied') : t('mcp.copy')}
        </button>
      </div>
      <p className="muted small">{hint}</p>
      <pre>{text}</pre>
    </div>
  )
}

/** Turn the assistant connection on or off and show how to connect clients. */
export function McpDialog({ onClose }: { onClose: () => void }) {
  const [s, setS] = useState<McpStatus | null>(null)
  useEffect(() => {
    mcpStatus().then(setS)
    const timer = setInterval(() => mcpStatus().then(setS), 2000)
    return () => clearInterval(timer)
  }, [])
  const change = (c: Parameters<typeof mcpConfigure>[0]) => mcpConfigure(c).then(setS)
  const snip = s && snippets(s)

  const dialogRef = useRef<HTMLDivElement>(null)
  useDialogFocus(dialogRef)
  return (
    <div className="palette-backdrop" onPointerDown={onClose}>
      <div className="export-dialog mcp-dialog" ref={dialogRef} role="dialog" aria-label={t('mcp.heading')} onPointerDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
        <header>
          <h2>{t('mcp.heading')}</h2>
          <button className="mini" onClick={onClose} aria-label={t('export.cancel')}>
            ✕
          </button>
        </header>
        <div className="mcp-body">
          <p className="small">{t('mcp.intro')}</p>
          {s && (
            <>
              <label className="export-row">
                <span>{t('mcp.enable')}</span>
                <Toggle label={t('mcp.enable')} value={s.enabled} onChange={(v) => change({ enabled: v })} />
              </label>
              <label className="export-row">
                <span>{t('mcp.readOnly')}</span>
                <Toggle label={t('mcp.readOnly')} value={s.read_only} onChange={(v) => change({ read_only: v })} />
              </label>
              <p className={`small mcp-state ${s.error ? 'error' : ''}`} role="status">
                {s.error
                  ? s.error
                  : !s.enabled
                    ? t('mcp.off')
                    : s.client && s.idle_seconds != null && s.idle_seconds < 120
                      ? t('mcp.connected').replace('{client}', s.client)
                      : t('mcp.waiting').replace('{url}', s.url)}
              </p>
              {s.enabled && snip && (
                <>
                  {s.command && <Snippet title="Claude Desktop" hint={t('mcp.hintClaudeDesktop')} text={snip.claudeDesktop} />}
                  <Snippet title="OpenCode" hint={t('mcp.hintOpencode')} text={snip.opencode} />
                  <Snippet title="Claude Code" hint={t('mcp.hintClaudeCode')} text={snip.claudeCode} />
                  {s.token && (
                    <button className="mini" onClick={() => change({ new_token: true })}>
                      {t('mcp.newToken')}
                    </button>
                  )}
                </>
              )}
              <p className="muted small">{t('mcp.undoHint')}</p>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
