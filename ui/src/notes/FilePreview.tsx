// A file of the note folder that is no note, shown in place of the editor:
// text, PDF, picture, video or sound.

import { useEffect, useState } from 'react'
import type { FileInfo } from '../generated/FileInfo'
import { t } from '../i18n'
import { fileSize, leafName, vaultFileUrl } from './vault'

/** Text files up to this size are shown; larger ones would freeze the view. */
const MAX_TEXT_BYTES = 2 * 1024 * 1024

function TextFile({ file, url }: { file: FileInfo; url: string }) {
  const [loaded, setLoaded] = useState<{ url: string; text: string | null } | null>(null)
  const tooLarge = file.size > MAX_TEXT_BYTES
  useEffect(() => {
    if (tooLarge) return
    let cancelled = false
    fetch(url)
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
      .then((text) => !cancelled && setLoaded({ url, text }))
      .catch(() => !cancelled && setLoaded({ url, text: null }))
    return () => {
      cancelled = true
    }
  }, [url, tooLarge])
  if (tooLarge) return <p className="muted file-hint">{t('notes.file.tooLarge')}</p>
  // What was loaded only counts for the file it was loaded for.
  const now = loaded?.url === url ? loaded : null
  if (!now) return <p className="muted file-hint">{t('notes.file.loading')}</p>
  if (now.text === null) return <p className="muted file-hint">{t('notes.file.failed')}</p>
  return (
    <pre className="file-text" tabIndex={0} aria-label={file.name}>
      {now.text}
    </pre>
  )
}

export function FilePreview({ file, onClose }: { file: FileInfo; onClose: () => void }) {
  // The time of the last change in the address: a file changed on disk is loaded again.
  const url = `${vaultFileUrl(file.name)}?v=${file.modified_ms}`
  const [failed, setFailed] = useState<string | null>(null)
  const broken = failed === url
  const fail = () => setFailed(url)
  return (
    <section className="note-pane file-pane" aria-label={file.name}>
      <header>
        <h2 title={file.name}>{file.name}</h2>
        <span className="muted small">
          {t(`notes.file.${file.kind}` as Parameters<typeof t>[0])} · {fileSize(file.size)}
        </span>
        <span className="spacer" />
        <button className="mini" onClick={onClose}>
          {t('notes.file.close')}
        </button>
      </header>
      <div className={`file-body file-${file.kind}`}>
        {broken ? (
          <p className="muted file-hint">{t('notes.file.failed')}</p>
        ) : file.kind === 'image' ? (
          <img src={url} alt={leafName(file.name)} onError={fail} />
        ) : file.kind === 'video' ? (
          <video key={url} controls preload="metadata" src={url} aria-label={file.name} onError={fail} />
        ) : file.kind === 'audio' ? (
          <audio key={url} controls preload="metadata" src={url} aria-label={file.name} onError={fail} />
        ) : file.kind === 'pdf' ? (
          <iframe key={url} src={url} title={file.name} />
        ) : (
          <TextFile file={file} url={url} />
        )}
      </div>
    </section>
  )
}
