import { invoke } from '@tauri-apps/api/core'
import { useEffect, useState } from 'react'
import { detectLocale, translate, type MessageKey } from './i18n'

interface AppInfo {
  name: string
  core_version: string
}

const locale = detectLocale()
const t = (key: MessageKey) => translate(locale, key)

export default function App() {
  const [info, setInfo] = useState<AppInfo | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    invoke<AppInfo>('app_info')
      .then(setInfo)
      .catch(() => setFailed(true))
  }, [])

  return (
    <main className="shell">
      <p className="empty">{t('app.emptyCanvas')}</p>
      <footer className="status">
        {info && `${t('app.coreVersion')} ${info.core_version}`}
        {failed && t('app.coreUnavailable')}
      </footer>
    </main>
  )
}
