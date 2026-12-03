// A slider whose value lives in the document: a change takes a round trip to
// the core, and without a local value the handle would lag or lose steps.

import { useEffect, useState, type InputHTMLAttributes } from 'react'

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> {
  value: number
  onValue: (value: number) => void
}

export function SmoothRange({ value, onValue, ...rest }: Props) {
  /** The value being set, until the document has caught up with it. */
  const [draft, setDraft] = useState<number | null>(null)
  useEffect(() => {
    if (draft !== null && Math.abs(draft - value) < 1e-9) setDraft(null)
  }, [draft, value])
  return (
    <input
      {...rest}
      type="range"
      value={draft ?? value}
      onChange={(e) => {
        const next = Number(e.target.value)
        setDraft(next)
        onValue(next)
      }}
      onBlur={() => setDraft(null)}
    />
  )
}
