import { useState } from 'react'
import { newId } from '../api'
import { prepareAttachment } from '../media/attach'
import { css } from '../canvas/color'
import type { Selection } from '../canvas/selection'
import { shapePath } from '../canvas/shapes'
import type { AppCatalog } from '../generated/AppCatalog'
import type { Command } from '../generated/Command'
import type { Document } from '../generated/Document'
import type { Fill } from '../generated/Fill'
import type { GridKind } from '../generated/GridKind'
import type { ImageFit } from '../generated/ImageFit'
import type { TextAlign } from '../generated/TextAlign'
import type { ResolvedSheet } from '../generated/ResolvedSheet'
import type { ShapeKind } from '../generated/ShapeKind'
import type { Sheet } from '../generated/Sheet'
import type { Style } from '../generated/Style'
import { t } from '../i18n'
import { ColorInput, NumberInput, Row, Section, Segmented, Select, SliderInput, Toggle } from './controls'
import { PaletteContext } from './paletteContext'
import {
  MIXED,
  overrideOf,
  patchStyle,
  resetStyle,
  resolvedOf,
  setTemplate,
  shared,
  targetsFor,
  templateOf,
  type StyleKey,
} from './formatting'

interface Props {
  doc: Document
  sheet: Sheet
  resolved: ResolvedSheet | undefined
  catalog: AppCatalog
  selection: Selection
  exec: (command: Command, mergeKey?: string) => unknown
  /** A change built from the newest document when it runs. */
  update: (build: (doc: Document) => Command | null, mergeKey?: string) => unknown
  /** Ends a merged undo step (after dragging a slider etc.). */
  seal: () => void
  onCopy: () => void
  onPaste: () => void
  canPaste: boolean
}

/** Resolves `branch` tokens for previews in the panel. */
function token(color: string | undefined, branch: string): string {
  if (!color) return 'none'
  if (color === 'branch') return css(branch)
  const m = /^branch:(\d+)$/.exec(color)
  if (m) return css(branch.slice(0, 7) + Math.round((Number(m[1]) / 100) * 255).toString(16).padStart(2, '0'))
  return css(color)
}

function fillPreview(fill: Fill | undefined, branch: string): string {
  if (!fill) return 'none'
  switch (fill.type) {
    case 'solid':
      return token(fill.color, branch)
    case 'linear':
      return token(fill.from, branch)
    case 'radial':
      return token(fill.inner, branch)
    case 'pattern':
      return token(fill.background, branch)
    default:
      return 'none'
  }
}

function ShapeIcon({ shape, style, branch }: { shape: ShapeKind; style?: Style; branch?: string }) {
  const w = 30
  const h = shape === 'star' || shape === 'diamond' || shape === 'cloud' ? 24 : 20
  const b = branch ?? '#868e96ff'
  const stroke = style ? (style.border_width === 0 ? 'none' : token(style.border_color ?? 'branch', b)) : 'currentColor'
  const fill = style ? fillPreview(style.fill, b) : 'none'
  return (
    <svg width={34} height={28} viewBox={`-2 -2 ${w + 4} ${h + 4}`} aria-hidden="true">
      {shape === 'underline' ? (
        <>
          <rect x={4} y={7} width={w - 8} height={3} rx={1.5} fill="currentColor" opacity={0.5} />
          <line x1={0} y1={h - 2} x2={w} y2={h - 2} stroke={style ? token('branch', b) : 'currentColor'} strokeWidth={2} />
        </>
      ) : shape === 'plain' ? (
        <rect x={4} y={h / 2 - 1.5} width={w - 8} height={3} rx={1.5} fill="currentColor" opacity={0.6} />
      ) : (
        <path d={shapePath(shape, w, h, 5)} fill={fill} stroke={stroke} strokeWidth={1.5} />
      )}
    </svg>
  )
}

/** Symbols offered for a topic; any other character can be typed into the field. */
const SYMBOLS = ['★', '☆', '✓', '✗', '!', '?', '⚠', '💡', '📌', '🔥', '⏰', '📅', '📎', '🔒', '🔑', '👤', '👥', '💬', '📞', '✉', '🏁', '🎯', '🚀', '⚙', '🔧', '📊', '📈', '📉', '💰', '🧪', '📝', '📁', '🌐', '🏠', '❤', '👍', '👎', '⬆', '⬇', '➡']

const BASIC_COLORS = ['#ffffffff', '#f1f3f5ff', '#ced4daff', '#868e96ff', '#343a40ff', '#000000ff']

export function FormatPanel(props: Props) {
  const theme = props.catalog.styles.themes.find((th) => th.id === props.doc.theme)
  const palette = [...new Set([...(theme?.branch_colors ?? []), ...(theme ? [theme.neutral_color] : []), ...BASIC_COLORS].map((c) => (c.length === 7 ? `${c}ff` : c).toLowerCase()))]
  return (
    <PaletteContext.Provider value={palette}>
      <FormatPanelBody {...props} />
    </PaletteContext.Provider>
  )
}

function FormatPanelBody({ doc, sheet, resolved, catalog, selection, exec, update, seal, onCopy, onPaste, canPaste }: Props) {
  const [templateName, setTemplateName] = useState<string | null>(null)
  const targets = targetsFor(sheet, selection.nodes, selection.edges, selection.frames)
  const kind = targets[0].type
  const styles = targets.map((x) => resolvedOf(resolved, x))
  const overrides = targets.map((x) => overrideOf(sheet, x))
  const val = <K extends StyleKey>(k: K) => shared(styles, k)
  const isOverridden = (k: StyleKey) => overrides.some((o) => o[k] !== undefined)
  // Patches apply to each target's newest override, so quick successive
  // changes (italic, then underline) never undo each other.
  const patchLatest = (patch: Partial<Style>, mergeKey?: string) =>
    update((d) => {
      const latest = d.sheets.find((x) => x.id === sheet.id)
      return latest ? patchStyle(latest, targets, patch) : null
    }, mergeKey ? `fmt:${mergeKey}` : undefined)
  const set = (patch: Partial<Style>, mergeKey?: string) => patchLatest(patch, mergeKey)
  const reset = (k: StyleKey) => patchLatest({ [k]: undefined })
  const firstBranch = kind === 'node' ? (resolved?.nodes[(targets[0] as { node: string }).node]?.branch_color ?? '#868e96ff') : '#868e96ff'

  const row = (label: string, k: StyleKey, control: React.ReactNode) => (
    <Row key={k} label={label} overridden={isOverridden(k)} onReset={() => reset(k)}>
      {control}
    </Row>
  )
  const color = (label: string, k: StyleKey, branch = false) =>
    row(
      label,
      k,
      <ColorInput label={label} value={val(k) as string} branch={branch} onChange={(c) => set({ [k]: c }, k)} />,
    )
  const num = (label: string, k: StyleKey, min: number, max: number, step = 1, unit?: string) =>
    row(
      label,
      k,
      <NumberInput label={label} value={val(k) as number} min={min} max={max} step={step} unit={unit} onChange={(v) => set({ [k]: v }, k)} onDone={seal} />,
    )
  const toggle = (label: string, k: StyleKey) =>
    row(label, k, <Toggle label={label} value={val(k) as boolean} onChange={(v) => set({ [k]: v })} />)
  const select = <T extends string | number>(label: string, k: StyleKey, options: T[], prefix: string) =>
    row(
      label,
      k,
      <Select<T>
        label={label}
        value={val(k) as T}
        options={options.map((o) => ({ value: o, label: t(`${prefix}.${o}`) }))}
        onChange={(v) => set({ [k]: v })}
      />,
    )

  const fillEditor = () => {
    const fill = val('fill')
    const f = fill === MIXED ? undefined : fill
    const type = fill === MIXED ? MIXED : f?.type
    const base = f && 'color' in f ? f.color : f?.type === 'linear' ? f.from : f?.type === 'radial' ? f.inner : '#4dabf7ff'
    const make = (ty: Fill['type']): Fill => {
      switch (ty) {
        case 'solid':
          return { type: 'solid', color: base }
        case 'linear':
          return { type: 'linear', from: base, to: '#ffffffff', angle: 90 }
        case 'radial':
          return { type: 'radial', inner: '#ffffffff', outer: base }
        case 'pattern':
          return { type: 'pattern', pattern: 'dots', color: base, background: '#ffffffff' }
        default:
          return { type: 'none' }
      }
    }
    const pickImage = (fit: ImageFit) => {
      const input = document.createElement('input')
      input.type = 'file'
      input.accept = 'image/*'
      input.onchange = async () => {
        const file = input.files?.[0]
        if (!file) return
        const a = await prepareAttachment(file)
        setFill({ type: 'image', asset: a.asset, fit })
      }
      input.click()
    }
    const setFill = (next: Fill, key?: string) => set({ fill: next }, key)
    return (
      <>
        {row(
          t('format.fill'),
          'fill',
          <Select<Fill['type']>
            label={t('format.fill')}
            value={type}
            options={(['none', 'solid', 'linear', 'radial', 'pattern', 'image'] as const).map((v) => ({ value: v, label: t(`fill.${v}`) }))}
            onChange={(v) => (v === 'image' ? pickImage(kind === 'sheet' ? 'tile' : 'cover') : setFill(make(v)))}
          />,
        )}
        {f?.type === 'solid' && (
          <Row label={t('format.color')}>
            <ColorInput label={t('format.color')} value={f.color} branch={kind === 'node'} onChange={(c) => setFill({ ...f, color: c }, 'fill')} />
          </Row>
        )}
        {f?.type === 'linear' && (
          <>
            <Row label={t('format.color')}>
              <ColorInput label={t('format.color')} value={f.from} branch={kind === 'node'} onChange={(c) => setFill({ ...f, from: c }, 'fill')} />
            </Row>
            <Row label={t('format.color2')}>
              <ColorInput label={t('format.color2')} value={f.to} branch={kind === 'node'} onChange={(c) => setFill({ ...f, to: c }, 'fill')} />
            </Row>
            <Row label={t('format.angle')}>
              <NumberInput label={t('format.angle')} value={f.angle} min={0} max={360} step={15} unit="°" onChange={(v) => setFill({ ...f, angle: v }, 'fill')} onDone={seal} />
            </Row>
          </>
        )}
        {f?.type === 'radial' && (
          <>
            <Row label={t('format.color')}>
              <ColorInput label={t('format.color')} value={f.inner} branch={kind === 'node'} onChange={(c) => setFill({ ...f, inner: c }, 'fill')} />
            </Row>
            <Row label={t('format.color2')}>
              <ColorInput label={t('format.color2')} value={f.outer} branch={kind === 'node'} onChange={(c) => setFill({ ...f, outer: c }, 'fill')} />
            </Row>
          </>
        )}
        {f?.type === 'image' && (
          <>
            <Row label={t('format.imageFit')}>
              <Select<ImageFit>
                label={t('format.imageFit')}
                value={f.fit}
                options={(['cover', 'contain', 'tile'] as const).map((v) => ({ value: v, label: t(`imageFit.${v}`) }))}
                onChange={(v) => setFill({ ...f, fit: v })}
              />
            </Row>
            <Row label="">
              <button className="mini" onClick={() => pickImage(f.fit)}>
                {t('format.imageReplace')}
              </button>
            </Row>
          </>
        )}
        {f?.type === 'pattern' && (
          <>
            <Row label={t('format.pattern')}>
              <Select
                label={t('format.pattern')}
                value={f.pattern}
                options={(['dots', 'stripes', 'grid', 'crosshatch'] as const).map((v) => ({ value: v, label: t(`pattern.${v}`) }))}
                onChange={(v) => setFill({ ...f, pattern: v })}
              />
            </Row>
            <Row label={t('format.color')}>
              <ColorInput label={t('format.color')} value={f.color} branch={kind === 'node'} onChange={(c) => setFill({ ...f, color: c }, 'fill')} />
            </Row>
            <Row label={t('format.color2')}>
              <ColorInput label={t('format.color2')} value={f.background} onChange={(c) => setFill({ ...f, background: c }, 'fill')} />
            </Row>
          </>
        )}
      </>
    )
  }

  const header = (
    <div className="fmt-actions">
      <button className="mini" onClick={onCopy} disabled={kind === 'sheet'} title={t('format.copy')}>
        {t('format.copy').replace(/ \(.*\)$/, '')}
      </button>
      <button className="mini" onClick={onPaste} disabled={!canPaste} title={t('format.paste')}>
        {t('format.paste').replace(/ \(.*\)$/, '')}
      </button>
      <button className="mini" onClick={() => exec(resetStyle(targets))} title={t('format.reset')}>
        {t('format.reset')}
      </button>
    </div>
  )

  const themeGrid = (
          <div className="theme-grid">
            {catalog.styles.themes.map((th) => {
              const bg = th.sheet.fill?.type === 'solid' ? th.sheet.fill.color : '#ffffff'
              const central = th.central.fill?.type === 'solid' ? th.central.fill.color : '#000000'
              return (
                <button
                  key={th.id}
                  className={`theme-card ${doc.theme === th.id ? 'on' : ''}`}
                  onClick={() => exec({ type: 'set_theme', theme: th.id })}
                  aria-pressed={doc.theme === th.id}
                >
                  <span className="theme-swatch" style={{ background: css(bg) }}>
                    <i style={{ background: css(central) }} />
                    {th.branch_colors.slice(0, 4).map((c) => (
                      <b key={c} style={{ background: css(c) }} />
                    ))}
                  </span>
                  <span>{navigator.language.startsWith('de') ? th.name_de : th.name_en}</span>
                </button>
              )
            })}
          </div>
  )
  // The colour scheme belongs to the document; it stays reachable whatever is selected.
  const themeSection = (
    <Section title={`${t('format.theme')} (${t('format.document')})`} defaultOpen={false}>
      {themeGrid}
    </Section>
  )

  if (kind === 'sheet') {
    return (
      <aside className="format-panel" aria-label={t('format.sheet')}>
        <h2>{t('format.document')}</h2>
        <Section title={t('format.theme')}>{themeGrid}</Section>
        <h2>{t('format.sheet')}</h2>
        <Section title={t('format.background')}>
          {fillEditor()}
          {row(
            t('format.grid'),
            'grid',
            <Segmented<GridKind>
              label={t('format.grid')}
              value={val('grid')}
              options={(['none', 'dots', 'lines'] as const).map((v) => ({ value: v, label: t(`grid.${v}`) }))}
              onChange={(v) => set({ grid: v })}
            />,
          )}
          {color(t('format.gridColor'), 'grid_color')}
          {num(t('format.gridSpacing'), 'grid_spacing', 4, 200)}
          {toggle(t('format.snap'), 'snap_to_grid')}
        </Section>
        {header}
      </aside>
    )
  }

  if (kind === 'frame') {
    return (
      <aside className="format-panel" aria-label={t('frame.title')}>
        <h2>
          {t('frame.title')} <small>{targets.length > 1 ? `${targets.length} ${t('format.selectionCount')}` : ''}</small>
        </h2>
        {header}
        <Section title={t('format.fill')}>
          {fillEditor()}
          {row(
            t('format.opacity'),
            'fill_opacity',
            <SliderInput label={t('format.opacity')} value={val('fill_opacity') as number} min={0} max={1} onChange={(v) => set({ fill_opacity: v }, 'fill_opacity')} onDone={seal} />,
          )}
        </Section>
        <Section title={t('format.border')}>
          {color(t('format.color'), 'border_color')}
          {num(t('format.width'), 'border_width', 0, 20, 0.5)}
          {select(t('format.dash'), 'border_dash', ['solid', 'dashed', 'dotted', 'dash_dot'], 'dash')}
          {num(t('format.radius'), 'border_radius', 0, 60)}
        </Section>
        <Section title={t('frame.titleBar')}>
          {row(
            t('format.font'),
            'font_family',
            <Select label={t('format.font')} value={val('font_family') as string} options={catalog.styles.fonts.map((f) => ({ value: f, label: f }))} onChange={(v) => set({ font_family: v })} />,
          )}
          {num(t('format.size'), 'font_size', 6, 72)}
          {select(t('format.weight'), 'font_weight', [300, 400, 500, 600, 700, 800], 'weight')}
          {color(t('format.color'), 'text_color')}
          {num(t('format.paddingX'), 'padding_x', 0, 200)}
          {num(t('format.paddingY'), 'padding_y', 0, 200)}
        </Section>
        {themeSection}
      </aside>
    )
  }

  if (kind === 'edge') {
    return (
      <aside className="format-panel" aria-label={t('format.links')}>
        <h2>
          {t('format.links')} <small>{targets.length > 1 ? `${targets.length} ${t('format.selectionCount')}` : ''}</small>
        </h2>
        {header}
        <Section title={t('format.line')}>
          {color(t('format.color'), 'line_color', true)}
          {num(t('format.width'), 'line_width', 0.5, 20, 0.5)}
          {select(t('format.dash'), 'line_dash', ['solid', 'dashed', 'dotted', 'dash_dot'], 'dash')}
          {select(t('format.lineShape'), 'line_shape', ['straight', 'curved', 'orthogonal'], 'line')}
          {select(t('format.arrowStart'), 'arrow_start', [...ARROWS], 'arrow')}
          {select(t('format.arrowEnd'), 'arrow_end', [...ARROWS], 'arrow')}
          {num(t('format.arrowSize'), 'arrow_size', 2, 40)}
          {toggle(t('format.lineJumps'), 'line_jumps')}
        </Section>
        <Section title={t('format.label')}>
          {row(
            t('format.font'),
            'font_family',
            <Select label={t('format.font')} value={val('font_family') as string} options={catalog.styles.fonts.map((f) => ({ value: f, label: f }))} onChange={(v) => set({ font_family: v })} />,
          )}
          {num(t('format.size'), 'font_size', 6, 72)}
          {color(t('format.color'), 'text_color')}
          {color(t('format.textBackground'), 'text_background')}
        </Section>
        {themeSection}
      </aside>
    )
  }

  // Topics
  const shape = val('shape')
  const assigned = targets.map((x) => templateOf(sheet, x))
  const template = assigned.every((v) => v === assigned[0]) ? assigned[0] : MIXED
  const currentShape = shape === MIXED ? undefined : shape
  const builtins = catalog.styles.templates.filter((tp) => tp.shape === currentShape)
  const userTemplates = Object.values(doc.templates)
  const templateStyle = (id: string | null): Style => {
    if (!id) return {}
    return catalog.styles.templates.find((tp) => tp.id === id)?.style ?? doc.templates[id]?.style ?? {}
  }

  const saveTemplate = (name: string) => {
    const first = targets[0]
    const style = { ...templateStyle(templateOf(sheet, first)), ...overrideOf(sheet, first) }
    const id = newId()
    exec({
      type: 'batch',
      commands: [
        { type: 'add_template', template: { id, name, style } },
        ...(setTemplate(targets, id) as { commands: Command[] }).commands,
        ...(resetStyle(targets) as { commands: Command[] }).commands,
      ],
    })
  }

  const isDefault = currentShape && typeof template === 'string' && doc.default_templates[currentShape] === template

  return (
    <aside className="format-panel" aria-label={sheet.kind === 'mindmap' ? t('format.topics') : t('format.elements')}>
      <h2>
        {sheet.kind === 'mindmap' ? (targets.length > 1 ? t('format.topics') : t('format.topic')) : targets.length > 1 ? t('format.elements') : t('format.element')} <small>{targets.length > 1 ? `${targets.length} ${t('format.selectionCount')}` : ''}</small>
      </h2>
      {header}

      <Section title={t('format.shape')}>
        <div className="shape-grid" role="radiogroup" aria-label={t('format.shape')}>
          {catalog.styles.shapes.map((k) => (
            <button
              key={k}
              role="radio"
              aria-checked={shape === k}
              className={shape === k ? 'on' : ''}
              title={t(`shape.${k}`)}
              aria-label={t(`shape.${k}`)}
              onClick={() => set({ shape: k })}
            >
              <ShapeIcon shape={k} />
            </button>
          ))}
        </div>
      </Section>

      <Section title={t('format.template')}>
        <div className="template-grid">
          <button className={template === null ? 'on' : ''} onClick={() => exec(setTemplate(targets, null))} title={t('format.templateNone')}>
            <span className="tpl-none">{t('format.templateNone')}</span>
          </button>
          {builtins.map((tp) => (
            <button
              key={tp.id}
              className={template === tp.id ? 'on' : ''}
              title={`${t(`shape.${tp.shape}`)} – ${t(`variant.${tp.variant}`)}`}
              aria-label={`${t(`shape.${tp.shape}`)} – ${t(`variant.${tp.variant}`)}`}
              onClick={() => exec(setTemplate(targets, tp.id))}
            >
              <ShapeIcon shape={tp.shape} style={tp.style} branch={firstBranch} />
            </button>
          ))}
          {userTemplates.map((tp) => (
            <button key={tp.id} className={`named ${template === tp.id ? 'on' : ''}`} title={tp.name} onClick={() => exec(setTemplate(targets, tp.id))}>
              <ShapeIcon shape={tp.style.shape ?? currentShape ?? 'rounded_rectangle'} style={tp.style} branch={firstBranch} />
              <span>{tp.name}</span>
            </button>
          ))}
        </div>
        {templateName === null ? (
          <div className="fmt-actions">
            <button className="mini" onClick={() => setTemplateName('')}>
              {t('format.saveTemplate')}
            </button>
            <button
              className="mini"
              disabled={!currentShape || typeof template !== 'string'}
              aria-pressed={!!isDefault}
              onClick={() =>
                currentShape &&
                exec({ type: 'set_default_template', shape: currentShape, template: isDefault ? null : (template as string) })
              }
            >
              {isDefault ? `✓ ${t('format.isDefault')}` : t('format.setDefault')}
            </button>
          </div>
        ) : (
          <form
            className="fmt-actions"
            onSubmit={(e) => {
              e.preventDefault()
              if (templateName.trim()) saveTemplate(templateName.trim())
              setTemplateName(null)
            }}
          >
            <input autoFocus placeholder={t('format.templateName')} value={templateName} onChange={(e) => setTemplateName(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setTemplateName(null)} />
            <button className="mini" type="submit">
              OK
            </button>
          </form>
        )}
      </Section>

      <Section title={t('format.fill')}>
        {fillEditor()}
        {row(
          t('format.opacity'),
          'fill_opacity',
          <SliderInput label={t('format.opacity')} value={val('fill_opacity') as number} min={0} max={1} onChange={(v) => set({ fill_opacity: v }, 'fill_opacity')} onDone={seal} />,
        )}
      </Section>

      <Section title={t('format.border')}>
        {color(t('format.color'), 'border_color', true)}
        {num(t('format.width'), 'border_width', 0, 20, 0.5)}
        {select(t('format.dash'), 'border_dash', ['solid', 'dashed', 'dotted', 'dash_dot'], 'dash')}
        {num(t('format.radius'), 'border_radius', 0, 60)}
        {toggle(t('format.double'), 'border_double')}
      </Section>

      <Section title={t('format.text')}>
        {row(
          t('format.font'),
          'font_family',
          <Select label={t('format.font')} value={val('font_family') as string} options={catalog.styles.fonts.map((f) => ({ value: f, label: f }))} onChange={(v) => set({ font_family: v })} />,
        )}
        {num(t('format.size'), 'font_size', 6, 120)}
        {select(t('format.weight'), 'font_weight', [300, 400, 500, 600, 700, 800], 'weight')}
        <div className="fmt-row">
          <span className="fmt-label" />
          <div className="fmt-control toggles">
            {(['italic', 'underline', 'strike'] as const).map((k) => (
              <button
                key={k}
                className={`mini ${val(k) === true ? 'on' : ''} ${val(k) === MIXED ? 'mixed' : ''} fmt-${k}`}
                aria-pressed={val(k) === true}
                aria-label={t(`format.${k}`)}
                title={t(`format.${k}`)}
                onClick={() => set({ [k]: val(k) !== true })}
              >
                {k === 'italic' ? 'I' : k === 'underline' ? 'U' : 'S'}
              </button>
            ))}
          </div>
          <span />
        </div>
        {row(
          t('format.align'),
          'text_align',
          <Segmented<TextAlign>
            label={t('format.align')}
            value={val('text_align')}
            options={(['left', 'center', 'right'] as const).map((v) => ({ value: v, label: t(`align.${v}`) }))}
            onChange={(v) => set({ text_align: v })}
          />,
        )}
        {color(t('format.color'), 'text_color', true)}
        {num(t('format.lineHeight'), 'line_height', 0.8, 3, 0.05)}
        {color(t('format.textBackground'), 'text_background', true)}
        {color(t('format.outline'), 'text_outline_color')}
        {num(`${t('format.outline')} ${t('format.width')}`, 'text_outline_width', 0, 10, 0.5)}
        {row(
          t('format.icon'),
          'icon',
          <input
            className="icon-input"
            aria-label={t('format.icon')}
            maxLength={8}
            value={val('icon') === MIXED ? '' : ((val('icon') as string) ?? '')}
            placeholder={val('icon') === MIXED ? '—' : '★ ✓ 💡'}
            onChange={(e) => set({ icon: e.target.value }, 'icon')}
            onBlur={seal}
          />,
        )}
        <div className="symbol-grid" role="group" aria-label={t('format.symbols')}>
          <button className="symbol-none" title={t('format.noSymbol')} aria-label={t('format.noSymbol')} onClick={() => set({ icon: '' })}>
            ∅
          </button>
          {SYMBOLS.map((symbol) => (
            <button key={symbol} className={val('icon') === symbol ? 'on' : ''} aria-pressed={val('icon') === symbol} aria-label={`${t('format.icon')} ${symbol}`} onClick={() => set({ icon: symbol })}>
              {symbol}
            </button>
          ))}
        </div>
      </Section>

      <Section title={t('format.effects')} defaultOpen={false}>
        {toggle(t('format.shadow'), 'shadow')}
        {color(`${t('format.shadow')} ${t('format.color')}`, 'shadow_color')}
        {num(`${t('format.shadow')} ${t('format.blur')}`, 'shadow_blur', 0, 60)}
        {num(`${t('format.shadow')} ${t('format.offset')}`, 'shadow_offset_y', -40, 40)}
        {toggle(t('format.glow'), 'glow')}
        {color(`${t('format.glow')} ${t('format.color')}`, 'glow_color', true)}
        {num(`${t('format.glow')} ${t('format.blur')}`, 'glow_blur', 0, 60)}
      </Section>

      <Section title={t('format.spacing')} defaultOpen={false}>
        {num(t('format.paddingX'), 'padding_x', 0, 120)}
        {num(t('format.paddingY'), 'padding_y', 0, 120)}
        {num(t('format.minWidth'), 'min_width', 0, 2000)}
        {num(t('format.maxTextWidth'), 'max_text_width', 40, 2000)}
        {num(t('format.margin'), 'margin', 0, 400)}
        {select(t('format.labelPosition'), 'label_position', ['inside', 'above', 'below', 'left', 'right'], 'label')}
      </Section>

      <Section title={t('format.branchLine')} defaultOpen={false}>
        {color(t('format.color'), 'line_color', true)}
        {num(t('format.width'), 'line_width', 0.5, 20, 0.5)}
        {select(t('format.dash'), 'line_dash', ['solid', 'dashed', 'dotted', 'dash_dot'], 'dash')}
        {select(t('format.lineShape'), 'line_shape', ['straight', 'curved', 'orthogonal'], 'line')}
        {toggle(t('format.taper'), 'line_taper')}
      </Section>
      {themeSection}
    </aside>
  )
}

const ARROWS = ['none', 'triangle', 'triangle_open', 'vee', 'diamond', 'diamond_open', 'circle', 'circle_open', 'bar'] as const
