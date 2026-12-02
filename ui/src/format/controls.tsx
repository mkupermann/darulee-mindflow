import { createContext, useContext, useId, useRef, useState, type ReactNode } from 'react'
import { css, rgbHex } from '../canvas/color'
import { t } from '../i18n'
import { MIXED, type Shared } from './formatting'

interface RowProps {
  label: string
  /** The value is set on the object itself (not inherited); shows a reset button. */
  overridden?: boolean
  onReset?: () => void
  children: ReactNode
}

export function Row({ label, overridden, onReset, children }: RowProps) {
  return (
    <div className={`fmt-row ${overridden ? 'overridden' : ''}`}>
      <span className="fmt-label">{label}</span>
      <div className="fmt-control">{children}</div>
      <button
        className="fmt-reset"
        title={t('format.resetField')}
        aria-label={t('format.resetField')}
        onClick={onReset}
        style={{ visibility: overridden && onReset ? 'visible' : 'hidden' }}
      >
        ↺
      </button>
    </div>
  )
}

export function Section({ title, children, defaultOpen = true }: { title: string; children: ReactNode; defaultOpen?: boolean }) {
  return (
    <details className="fmt-section" open={defaultOpen}>
      <summary>{title}</summary>
      <div className="fmt-body">{children}</div>
    </details>
  )
}

interface ColorProps {
  value: Shared<string>
  onChange: (color: string) => void
  /** Offer "branch colour" (only meaningful for topics and lines). */
  branch?: boolean
  label: string
}

/** Colours of the document's colour scheme, offered before the free colour picker. */
export const PaletteContext = createContext<string[]>([])

const RECENT_KEY = 'recentColors'
function recentColors(): string[] {
  try {
    const stored = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]')
    return Array.isArray(stored) ? stored.filter((c) => /^#[0-9a-f]{8}$/i.test(c)).slice(0, 8) : []
  } catch {
    return []
  }
}
function rememberColor(color: string) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([color, ...recentColors().filter((c) => c !== color)].slice(0, 8)))
  } catch {
    // Without storage there are simply no recent colours.
  }
}

/**
 * Colour well with the scheme's colours and the last used ones. A picked colour
 * is applied exactly as picked (opaque), whatever transparency the preset had.
 */
export function ColorInput({ value, onChange, branch, label }: ColorProps) {
  const mixed = value === MIXED
  const current = typeof value === 'string' ? value : undefined
  const transparent = !!current && current.length === 9 && current.slice(7) === '00'
  const scheme = useContext(PaletteContext)
  const [open, setOpen] = useState(false)
  const picked = useRef<string | null>(null)
  const choose = (c: string) => {
    rememberColor(c)
    onChange(c)
    setOpen(false)
  }
  const swatches = (colors: string[], title: string) =>
    colors.length > 0 && (
      <div className="palette-row" role="group" aria-label={title}>
        <small>{title}</small>
        {colors.map((c) => (
          <button key={c} className="palette-color" style={{ background: css(c) }} title={c.slice(0, 7)} aria-label={`${label}: ${c.slice(0, 7)}`} onClick={() => choose(c)} />
        ))}
      </div>
    )
  return (
    <div className="color-input">
      <label className={`swatch ${mixed ? 'mixed' : ''} ${transparent ? 'transparent' : ''}`} title={mixed ? t('format.mixed') : current}>
        <span style={{ background: mixed || !current ? undefined : css(current) }} />
        <input
          type="color"
          aria-label={label}
          value={rgbHex(current)}
          onChange={(e) => {
            picked.current = `${e.target.value}ff`
            onChange(picked.current)
          }}
          onBlur={() => {
            if (picked.current) rememberColor(picked.current)
            picked.current = null
          }}
        />
      </label>
      <button className="mini palette-toggle" aria-expanded={open} aria-label={`${label}: ${t('format.palette')}`} title={t('format.palette')} onClick={() => setOpen((o) => !o)}>
        ▾
      </button>
      {open && (
        <div
          className="palette-pop"
          onKeyDown={(e) => {
            if (e.key !== 'Escape') return
            e.stopPropagation()
            setOpen(false)
          }}
        >
          {swatches(scheme, t('format.paletteScheme'))}
          {swatches(recentColors(), t('format.paletteRecent'))}
        </div>
      )}
      {branch && (
        <button className="mini" onClick={() => onChange('branch')} title={t('format.branchColor')}>
          {t('format.branchColor')}
        </button>
      )}
      <button className="mini" onClick={() => onChange('#00000000')} title={t('format.transparent')} aria-label={t('format.transparent')}>
        ⌀
      </button>
    </div>
  )
}

interface NumberProps {
  value: Shared<number>
  onChange: (v: number) => void
  onDone?: () => void
  min: number
  max: number
  step?: number
  label: string
  unit?: string
}

export function NumberInput({ value, onChange, onDone, min, max, step = 1, label, unit }: NumberProps) {
  const mixed = value === MIXED
  const id = useId()
  return (
    <div className="number-input">
      <input
        id={id}
        type="number"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        title={`${min} – ${max}`}
        placeholder={mixed ? '—' : undefined}
        value={mixed || value === undefined ? '' : Math.round(value * 100) / 100}
        onChange={(e) => {
          const v = Number(e.target.value)
          if (e.target.value !== '' && Number.isFinite(v)) onChange(Math.min(max, Math.max(min, v)))
        }}
        onBlur={onDone}
      />
      {unit && <span className="unit">{unit}</span>}
    </div>
  )
}

export function SliderInput({ value, onChange, onDone, min, max, step = 0.01, label }: NumberProps) {
  const mixed = value === MIXED
  return (
    <div className="slider-input">
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={mixed || value === undefined ? (min + max) / 2 : value}
        className={mixed ? 'mixed' : ''}
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerUp={onDone}
        onBlur={onDone}
      />
      <span className="unit">{mixed ? '—' : value === undefined ? '' : `${Math.round(value * 100)} %`}</span>
    </div>
  )
}

interface SelectProps<T extends string | number> {
  value: Shared<T>
  options: { value: T; label: string }[]
  onChange: (v: T) => void
  label: string
}

export function Select<T extends string | number>({ value, options, onChange, label }: SelectProps<T>) {
  const mixed = value === MIXED
  return (
    <select
      aria-label={label}
      value={mixed || value === undefined ? '' : String(value)}
      onChange={(e) => {
        const opt = options.find((o) => String(o.value) === e.target.value)
        if (opt) onChange(opt.value)
        // Give the keyboard back to the map: shortcuts do nothing while a list has focus.
        e.target.blur()
      }}
    >
      {mixed && <option value="">{t('format.mixed')}</option>}
      {/* A value outside the list (from the colour scheme) is shown as it is, not as the first entry. */}
      {!mixed && value !== undefined && !options.some((o) => o.value === value) && <option value={String(value)}>{String(value)}</option>}
      {options.map((o) => (
        <option key={String(o.value)} value={String(o.value)}>
          {o.label}
        </option>
      ))}
    </select>
  )
}

interface SegmentedProps<T extends string> {
  value: Shared<T>
  options: { value: T; label: string; icon?: ReactNode }[]
  onChange: (v: T) => void
  label: string
}

export function Segmented<T extends string>({ value, options, onChange, label }: SegmentedProps<T>) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          role="radio"
          aria-checked={value === o.value}
          className={value === o.value ? 'on' : ''}
          title={o.label}
          onClick={() => onChange(o.value)}
        >
          {o.icon ?? o.label}
        </button>
      ))}
    </div>
  )
}

export function Toggle({ value, onChange, label }: { value: Shared<boolean>; onChange: (v: boolean) => void; label: string }) {
  const mixed = value === MIXED
  return (
    <input
      type="checkbox"
      className="toggle"
      aria-label={label}
      checked={value === true}
      ref={(el) => {
        if (el) el.indeterminate = mixed
      }}
      onChange={(e) => onChange(e.target.checked)}
    />
  )
}
