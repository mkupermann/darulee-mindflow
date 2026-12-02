import { useId, type ReactNode } from 'react'
import { rgbHex } from '../canvas/color'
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

/** Colour well; keeps the current alpha when a new colour is picked. */
export function ColorInput({ value, onChange, branch, label }: ColorProps) {
  const mixed = value === MIXED
  const current = typeof value === 'string' ? value : undefined
  const alphaHex = current && current.length === 9 ? current.slice(7) : 'ff'
  const transparent = alphaHex === '00'
  return (
    <div className="color-input">
      <label className={`swatch ${mixed ? 'mixed' : ''} ${transparent ? 'transparent' : ''}`} title={mixed ? t('format.mixed') : current}>
        <span style={{ background: mixed || !current ? undefined : current }} />
        <input
          type="color"
          aria-label={label}
          value={rgbHex(current)}
          onChange={(e) => onChange(`${e.target.value}${transparent ? 'ff' : alphaHex}`)}
        />
      </label>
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
