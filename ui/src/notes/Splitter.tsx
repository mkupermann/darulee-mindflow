// A vertical line between two panes that can be dragged (or moved with the
// arrow keys) to make one side wider.

import { useRef } from 'react'

interface Props {
  /** Current position, as the caller measures it (pixels or a share). */
  value: number
  min: number
  max: number
  /** How much one arrow key press moves. */
  step: number
  /** The new value for a pointer that moved `dx` pixels since the drag began. */
  fromDrag: (start: number, dx: number) => number
  onChange: (value: number) => void
  /** Double click: back to the default. */
  onReset: () => void
  label: string
}

export function Splitter({ value, min, max, step, fromDrag, onChange, onReset, label }: Props) {
  const drag = useRef<{ x: number; start: number } | null>(null)
  const set = (v: number) => onChange(Math.min(max, Math.max(min, v)))
  return (
    <div
      className="splitter"
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={Math.round(value * 100) / 100}
      tabIndex={0}
      title={label}
      onPointerDown={(e) => {
        e.preventDefault()
        drag.current = { x: e.clientX, start: value }
        e.currentTarget.setPointerCapture(e.pointerId)
        e.currentTarget.classList.add('dragging')
      }}
      onPointerMove={(e) => {
        if (drag.current) set(fromDrag(drag.current.start, e.clientX - drag.current.x))
      }}
      onPointerUp={(e) => {
        drag.current = null
        e.currentTarget.classList.remove('dragging')
      }}
      onPointerCancel={(e) => {
        drag.current = null
        e.currentTarget.classList.remove('dragging')
      }}
      onDoubleClick={onReset}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault()
          e.stopPropagation()
          set(value + (e.key === 'ArrowRight' ? step : -step))
        }
      }}
    />
  )
}
