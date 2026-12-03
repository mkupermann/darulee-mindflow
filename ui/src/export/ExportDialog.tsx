import { useEffect, useState, useRef } from 'react'
import { assetUrl } from '../api'
import { Segmented, Select, Toggle } from '../format/controls'
import type { ExportContent } from '../generated/ExportContent'
import { t } from '../i18n'
import { useDialogFocus } from '../useDialogFocus'
import { buildPages, isOutlineFormat, DEFAULT_SETTINGS, EXPORT_STORAGE, loadSettings, type ExportContext, type ExportFormat, type ExportScope, type ExportSettings } from './exporter'
import type { MapMode, Orientation, Paper } from './pages'

const CONTENT_KEYS: (keyof ExportContent)[] = ['notes', 'attachments', 'tasks', 'people', 'links', 'tags', 'collapsed']

interface Props {
  ctx: ExportContext
  onExport: (s: ExportSettings) => void
  onClose: () => void
  /** Start with this format instead of the last one used. */
  format?: ExportFormat
}

/** Choose format, scope, paper and contents; shows a preview of the first page. */
export function ExportDialog({ ctx, onExport, onClose, format }: Props) {
  const [s, setS] = useState<ExportSettings>(() => {
    const stored = format ? { ...loadSettings(), format } : loadSettings()
    // The diagram formats only fit their own kind of sheet.
    const loaded = (stored.format === 'bpmn' || stored.format === 'archimate') && stored.format !== ctx.sheet.kind ? { ...stored, format: 'pdf' as const } : stored
    // A branch export needs a selected topic.
    if (loaded.scope === 'selection' && (!ctx.selected?.length || isOutlineFormat(loaded.format))) return { ...loaded, scope: 'sheet' }
    return loaded.scope === 'branch' && !ctx.focused ? { ...loaded, scope: 'sheet' } : loaded
  })
  const set = (patch: Partial<ExportSettings>) => setS((x) => ({ ...x, ...patch }))
  const setup = (patch: Partial<ExportSettings['setup']>) => setS((x) => ({ ...x, setup: { ...x.setup, ...patch } }))
  const content = (k: keyof ExportContent, v: boolean) => setS((x) => ({ ...x, content: { ...x.content, [k]: v } }))
  useEffect(() => localStorage.setItem(EXPORT_STORAGE, JSON.stringify(s)), [s])

  const isImage = s.format === 'png' || s.format === 'jpg'
  const paged = s.format === 'pdf' || isImage
  const outline = isOutlineFormat(s.format)
  const hasContent = outline || (s.format === 'pdf' && s.details)
  const singleSheet = isImage || s.format === 'svg' || s.format === 'freemind' || s.format === 'bpmn'
  const model = s.format === 'bpmn' || s.format === 'archimate'

  // Preview of the first page (or the drawing), rebuilt when settings change.
  const [preview, setPreview] = useState<{ url: string; count: number; w: number; h: number } | null>(null)
  const key = JSON.stringify([s, ctx.sheet.id, ctx.focused])
  useEffect(() => {
    if (outline) return
    let cancelled = false
    const timer = setTimeout(async () => {
      const pages = await buildPages(s.format === 'svg' ? { ...s, setup: { ...s.setup, paper: 'fit' } } : isImage ? { ...s, setup: { ...s.setup, mapMode: 'fit' } } : s, ctx).catch(() => [])
      if (cancelled) return
      const first = pages[0]
      if (!first) return setPreview(null)
      const size = /width="([\d.]+)" height="([\d.]+)"/.exec(first)
      // An SVG shown as an image may not load other files, so pictures are embedded.
      const assets = [...new Set([...first.matchAll(/href="asset:([^"]+)"/g)].map((m) => m[1]))]
      const embedded = new Map<string, string>()
      await Promise.all(
        assets.map(async (a) => {
          try {
            const blob = await (await fetch(assetUrl(a))).blob()
            const data = await new Promise<string>((resolve, reject) => {
              const reader = new FileReader()
              reader.onload = () => resolve(String(reader.result))
              reader.onerror = () => reject(reader.error)
              reader.readAsDataURL(blob)
            })
            embedded.set(a, data)
          } catch {
            // The preview shows the placeholder for this picture; the export itself is not affected.
          }
        }),
      )
      if (cancelled) return
      const shown = first.replace(/href="asset:([^"]+)"/g, (_, a: string) => `href="${embedded.get(a) ?? assetUrl(a)}"`)
      setPreview({ url: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(shown)}`, count: pages.length, w: Number(size?.[1] ?? 0), h: Number(size?.[2] ?? 0) })
    }, 150)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const pixels = preview && isImage ? (s.setup.paper === 'fit' ? { w: (preview.w / 0.75) * s.scale, h: (preview.h / 0.75) * s.scale } : { w: (preview.w * s.dpi) / 72, h: (preview.h * s.dpi) / 72 }) : null
  const summary =
    outline
      ? t(`export.summary.${s.format}`)
      : !preview
        ? t('export.empty')
        : pixels
          ? `${Math.round(pixels.w)} × ${Math.round(pixels.h)} px`
          : s.format === 'svg'
            ? `${Math.round(preview.w / 0.75)} × ${Math.round(preview.h / 0.75)} px`
            : t(preview.count === 1 ? 'export.pageOne' : 'export.pageCount').replace('{count}', String(preview.count))

  const row = (label: string, control: React.ReactNode) => (
    <label className="export-row">
      <span>{label}</span>
      {control}
    </label>
  )

  const dialogRef = useRef<HTMLDivElement>(null)
  useDialogFocus(dialogRef)
  return (
    <div className="palette-backdrop" onPointerDown={onClose}>
      <div className="export-dialog" ref={dialogRef} role="dialog" aria-label={t('export.title')} onPointerDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
        <header>
          <h2>{t('export.title')}</h2>
          <button className="mini" onClick={onClose} aria-label={t('export.cancel')}>
            ✕
          </button>
        </header>
        <div className="export-body">
          <div className="export-form">
            <Segmented<ExportFormat>
              label={t('export.format')}
              value={s.format}
              options={(['pdf', 'png', 'jpg', 'svg', 'markdown'] as const).map((v) => ({ value: v, label: t(`export.fmt.${v}`) }))}
              onChange={(v) => set({ format: v })}
            />
            <Segmented<ExportFormat>
              label={t('export.formatMore')}
              value={s.format}
              options={([...(ctx.sheet.kind === 'bpmn' ? (['bpmn'] as const) : ctx.sheet.kind === 'archimate' ? (['archimate'] as const) : []), 'pptx', 'html', 'opml', 'freemind', 'text'] as const).map((v) => ({ value: v, label: t(`export.fmt.${v}`) }))}
              onChange={(v) => set({ format: v })}
            />

            <h3>{t('export.scope')}</h3>
            {row(
              t('export.scope'),
              <Select<ExportScope>
                label={t('export.scope')}
                value={(singleSheet && s.scope === 'all') || (outline && s.scope === 'selection') ? 'sheet' : s.scope}
                options={[
                  { value: 'sheet', label: t('export.scope.sheet') },
                  ...(singleSheet ? [] : [{ value: 'all' as const, label: t('export.scope.all') }]),
                  ...(ctx.focused ? [{ value: 'branch' as const, label: t('export.scope.branch') }] : []),
                  // Only what is selected, as a picture; the text formats export whole branches.
                  ...(ctx.selected?.length && !outline ? [{ value: 'selection' as const, label: `${t('export.scope.selection')} (${ctx.selected.length})` }] : []),
                ]}
                onChange={(v) => set({ scope: v })}
              />,
            )}

            {paged && (
              <>
                <h3>{t('export.page')}</h3>
                {row(
                  t('export.paper'),
                  <Select<Paper>
                    label={t('export.paper')}
                    value={s.setup.paper}
                    options={(['a4', 'a3', 'a5', 'letter', 'legal', 'fit'] as const).map((v) => ({ value: v, label: t(`export.paper.${v}`) }))}
                    onChange={(v) => setup({ paper: v })}
                  />,
                )}
                {s.setup.paper !== 'fit' &&
                  row(
                    t('export.orientation'),
                    <Select<Orientation>
                      label={t('export.orientation')}
                      value={s.setup.orientation}
                      options={(['auto', 'portrait', 'landscape'] as const).map((v) => ({ value: v, label: t(`export.orientation.${v}`) }))}
                      onChange={(v) => setup({ orientation: v })}
                    />,
                  )}
                {row(
                  t('export.margin'),
                  <Select<number>
                    label={t('export.margin')}
                    value={s.setup.marginMm}
                    options={[0, 5, 10, 12, 15, 20, 25].map((v) => ({ value: v, label: `${v} mm` }))}
                    onChange={(v) => setup({ marginMm: v })}
                  />,
                )}
                {s.format === 'pdf' &&
                  s.setup.paper !== 'fit' &&
                  row(
                    t('export.mapMode'),
                    <Select<MapMode>
                      label={t('export.mapMode')}
                      value={s.setup.mapMode}
                      options={(['fit', 'tile'] as const).map((v) => ({ value: v, label: t(`export.mapMode.${v}`) }))}
                      onChange={(v) => setup({ mapMode: v })}
                    />,
                  )}
                {row(t('export.header'), <Toggle label={t('export.header')} value={s.setup.header} onChange={(v) => setup({ header: v })} />)}
              </>
            )}

            {(isImage || s.format === 'svg') && (
              <>
                <h3>{t('export.image')}</h3>
                {isImage && s.setup.paper === 'fit' &&
                  row(
                    t('export.scale'),
                    <Select<number> label={t('export.scale')} value={s.scale} options={[1, 2, 3, 4].map((v) => ({ value: v, label: `${v}×` }))} onChange={(v) => set({ scale: v })} />,
                  )}
                {isImage && s.setup.paper !== 'fit' &&
                  row(
                    t('export.dpi'),
                    <Select<number> label={t('export.dpi')} value={s.dpi} options={[72, 150, 300, 600].map((v) => ({ value: v, label: `${v} dpi` }))} onChange={(v) => set({ dpi: v })} />,
                  )}
                {s.format === 'jpg' &&
                  row(
                    t('export.quality'),
                    <Select<number> label={t('export.quality')} value={s.quality} options={[60, 75, 85, 90, 95, 100].map((v) => ({ value: v, label: `${v} %` }))} onChange={(v) => set({ quality: v })} />,
                  )}
                {s.format === 'png' && s.setup.paper === 'fit' && row(t('export.transparent'), <Toggle label={t('export.transparent')} value={s.transparent} onChange={(v) => set({ transparent: v })} />)}
              </>
            )}

            {(s.format === 'pdf' || (outline && !model)) && (
              <>
                <h3>{t('export.contents')}</h3>
                {s.format === 'html' && row(t('export.withMap'), <Toggle label={t('export.withMap')} value={s.map} onChange={(v) => set({ map: v })} />)}
                {s.format === 'pdf' && (
                  <>
                    {row(t('export.withMap'), <Toggle label={t('export.withMap')} value={s.map} onChange={(v) => set({ map: v || !s.details, details: v ? s.details : true })} />)}
                    {row(t('export.withDetails'), <Toggle label={t('export.withDetails')} value={s.details} onChange={(v) => set({ details: v || !s.map, map: v ? s.map : true })} />)}
                  </>
                )}
                <div className={`export-content ${hasContent ? '' : 'disabled'}`}>
                  {CONTENT_KEYS.map((k) => (
                    <label key={k} className="export-check">
                      <input type="checkbox" disabled={!hasContent} checked={s.content[k]} onChange={(e) => content(k, e.target.checked)} />
                      {t(`export.content.${k}`)}
                    </label>
                  ))}
                </div>
              </>
            )}
            {isImage && <p className="muted small">{t('export.imageHint')}</p>}
          </div>

          <div className="export-preview">
            {outline ? (
              <div className="export-md-hint">
                <p>{t(`export.hint.${s.format}`)}</p>
              </div>
            ) : preview ? (
              <img src={preview.url} alt={t('export.preview')} />
            ) : (
              <p className="muted small">{t('export.empty')}</p>
            )}
            <p className="muted small export-summary">{summary}</p>
          </div>
        </div>
        <footer>
          <button className="mini" onClick={() => setS(DEFAULT_SETTINGS)}>
            {t('export.reset')}
          </button>
          <span className="spacer" />
          <button className="mini" onClick={onClose}>
            {t('export.cancel')}
          </button>
          <button className="mini primary" autoFocus disabled={!outline && !preview} onClick={() => onExport(s)}>
            {t('export.run')}
          </button>
        </footer>
      </div>
    </div>
  )
}
