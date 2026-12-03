// Tabs under the toolbar: every sheet and every open note, to move between
// them with one click or ⌃Tab.

import { Icon } from '../canvas/Icons'
import type { MessageKey } from '../i18n'
import { tabKey, type Tab } from './tabs'

interface Props {
  tabs: Tab[]
  active: string | null
  onPick: (tab: Tab) => void
  onClose: (tab: Tab) => void
  t: (key: MessageKey) => string
}

export function TabBar({ tabs, active, onPick, onClose, t }: Props) {
  return (
    <nav className="tabbar" role="tablist" aria-label={t('tabs.label')}>
      {tabs.map((tab) => {
        const key = tabKey(tab)
        const on = key === active
        const icon = tab.kind === 'note' ? 'note' : tab.sheetKind === 'mindmap' ? 'map' : 'shapes'
        const kind = tab.kind === 'note' ? t('tabs.note') : tab.sheetKind === 'bpmn' ? 'BPMN' : tab.sheetKind === 'archimate' ? 'ArchiMate' : t('tabs.sheet')
        return (
          <div key={key} className={`tab ${on ? 'on' : ''} ${tab.kind}`} data-tab={key}>
            <button
              type="button"
              role="tab"
              aria-selected={on}
              title={`${kind}: ${tab.kind === 'note' ? tab.id : tab.name}`}
              onClick={() => onPick(tab)}
              onAuxClick={(e) => {
                // Middle click closes a note, as in browsers.
                if (e.button === 1 && tab.kind === 'note') onClose(tab)
              }}
            >
              <Icon name={icon} size={14} />
              <span className="tab-name">{tab.name}</span>
            </button>
            {tab.kind === 'note' && (
              <button type="button" className="tab-close" aria-label={`${t('tabs.close')}: ${tab.name}`} title={t('tabs.close')} onClick={() => onClose(tab)}>
                ×
              </button>
            )}
          </div>
        )
      })}
    </nav>
  )
}
