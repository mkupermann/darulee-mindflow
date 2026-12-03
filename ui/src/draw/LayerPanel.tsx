// The layers of a sheet, topmost first as in drawing programs: show or hide,
// lock, fade, rename, re-order, add, duplicate, merge and delete.

import { useState } from 'react'
import type { Layer } from '../generated/Layer'
import type { MessageKey } from '../i18n'
import { SmoothRange } from './SmoothRange'

interface Props {
  /** From the bottom up, as stored. */
  layers: Layer[]
  /** Strokes per layer id. */
  counts: Map<string, number>
  /** The layer new strokes go to. */
  active: string | null
  /** Selected strokes that could be moved to another layer. */
  selected: number
  onActive: (id: string) => void
  /** `step` names a change that continues the one before it (dragging a slider). */
  onPatch: (id: string, change: Partial<Pick<Layer, 'name' | 'visible' | 'locked' | 'opacity'>>, step?: string) => void
  onAdd: () => void
  onRemove: (id: string) => void
  onShift: (id: string, by: 1 | -1) => void
  onDuplicate: (id: string) => void
  onMergeDown: (id: string) => void
  onMoveSelection: (id: string) => void
  onClose: () => void
  /** The bar of drawing tools is shown above; the panel sits below it. */
  belowBar: boolean
  t: (key: MessageKey) => string
}

const Eye = ({ off }: { off: boolean }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" />
    {off && <path d="M4 4l16 16" />}
  </svg>
)

const Lock = ({ open }: { open: boolean }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="5" y="11" width="14" height="9" rx="2" />
    <path d={open ? 'M8 11V7a4 4 0 0 1 7.5-2' : 'M8 11V7a4 4 0 0 1 8 0v4'} />
  </svg>
)

export function LayerPanel(props: Props) {
  const { layers, t } = props
  const [renaming, setRenaming] = useState<string | null>(null)
  const top = layers.length - 1
  const active = layers.find((l) => l.id === props.active) ?? null
  const below = active ? layers.slice(0, layers.indexOf(active)).some((l) => !l.content) : false
  return (
    <div className={`layer-panel overlay ${props.belowBar ? 'below-bar' : ''}`} role="region" aria-label={t('layers.title')}>
      <header>
        <strong>{t('layers.title')}</strong>
        <button type="button" className="draw-close" title={t('layers.close')} aria-label={t('layers.close')} onClick={props.onClose}>
          ×
        </button>
      </header>
      <ul className="layer-list">
        {layers
          .map((l, i) => ({ l, i }))
          .reverse()
          .map(({ l, i }) => {
            const isActive = l.id === props.active
            const count = props.counts.get(l.id) ?? 0
            return (
              <li key={l.id} className={`layer-row ${isActive ? 'on' : ''} ${l.visible ? '' : 'hidden'}`} data-layer={l.id}>
                <div className="layer-main">
                  <button type="button" className="layer-icon" aria-pressed={l.visible} title={l.visible ? t('layers.hide') : t('layers.show')} aria-label={`${l.visible ? t('layers.hide') : t('layers.show')}: ${l.name}`} onClick={() => props.onPatch(l.id, { visible: !l.visible })}>
                    <Eye off={!l.visible} />
                  </button>
                  <button type="button" className={`layer-icon ${l.locked ? 'set' : ''}`} aria-pressed={l.locked} title={l.locked ? t('layers.unlock') : t('layers.lock')} aria-label={`${l.locked ? t('layers.unlock') : t('layers.lock')}: ${l.name}`} onClick={() => props.onPatch(l.id, { locked: !l.locked })}>
                    <Lock open={!l.locked} />
                  </button>
                  {renaming === l.id ? (
                    <input
                      className="layer-name-input"
                      autoFocus
                      defaultValue={l.name}
                      maxLength={80}
                      aria-label={t('layers.rename')}
                      onFocus={(e) => e.target.select()}
                      onBlur={(e) => {
                        const name = e.target.value.trim()
                        setRenaming(null)
                        if (name && name !== l.name) props.onPatch(l.id, { name })
                      }}
                      onKeyDown={(e) => {
                        e.stopPropagation()
                        if (e.key === 'Enter') e.currentTarget.blur()
                        if (e.key === 'Escape') setRenaming(null)
                      }}
                    />
                  ) : l.content ? (
                    <span className="layer-name" title={t('layers.contentHint')} onDoubleClick={() => setRenaming(l.id)}>
                      {l.name}
                    </span>
                  ) : (
                    <button type="button" className="layer-name" aria-pressed={isActive} title={t('layers.activeHint')} onClick={() => props.onActive(l.id)} onDoubleClick={() => setRenaming(l.id)}>
                      {l.name}
                    </button>
                  )}
                  <span className="layer-count">{l.content ? t('layers.contentTag') : count}</span>
                  <button type="button" className="layer-icon small" disabled={i === top} title={t('layers.up')} aria-label={`${t('layers.up')}: ${l.name}`} onClick={() => props.onShift(l.id, 1)}>
                    ↑
                  </button>
                  <button type="button" className="layer-icon small" disabled={i === 0} title={t('layers.down')} aria-label={`${t('layers.down')}: ${l.name}`} onClick={() => props.onShift(l.id, -1)}>
                    ↓
                  </button>
                </div>
                <label className="layer-opacity" title={t('layers.opacity')}>
                  <SmoothRange min={0} max={1} step={0.05} value={l.opacity} aria-label={`${t('layers.opacity')}: ${l.name}`} onValue={(opacity) => props.onPatch(l.id, { opacity }, `layer-opacity-${l.id}`)} />
                  <span>{Math.round(l.opacity * 100)} %</span>
                </label>
              </li>
            )
          })}
      </ul>
      <footer>
        <button type="button" className="mini" title={t('layers.addHint')} onClick={props.onAdd}>
          + {t('layers.add')}
        </button>
        <button type="button" className="mini" disabled={!active} title={t('layers.duplicateHint')} onClick={() => active && props.onDuplicate(active.id)}>
          {t('layers.duplicate')}
        </button>
        <button type="button" className="mini" disabled={!active || !below} title={t('layers.mergeHint')} onClick={() => active && props.onMergeDown(active.id)}>
          {t('layers.merge')}
        </button>
        <button type="button" className="mini" disabled={!active} title={t('layers.removeHint')} onClick={() => active && props.onRemove(active.id)}>
          {t('layers.remove')}
        </button>
        {props.selected > 0 && active && (
          <button type="button" className="mini wide" title={t('layers.moveSelectionHint')} onClick={() => props.onMoveSelection(active.id)}>
            {t('layers.moveSelection')} ({props.selected})
          </button>
        )}
      </footer>
      <p className="draw-hint">{t('layers.hint')}</p>
    </div>
  )
}
