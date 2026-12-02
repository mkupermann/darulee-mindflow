import { useLayoutEffect, useRef } from 'react'
import { BADGE_GAP, badgeSize, fontFor, LINE_HEIGHT, type SceneNode } from './scene'
import { toScreen, type Viewport } from './viewport'

export type AfterCommit = 'none' | 'child' | 'sibling'

interface Props {
  /** The node as measured with the current draft text. */
  n: SceneNode
  viewport: Viewport
  value: string
  onChange: (text: string) => void
  /** Select all text on open (new topics), otherwise place the caret at the end. */
  selectAll: boolean
  onCommit: (then: AfterCommit) => void
  onCancel: () => void
}

/**
 * Text editor laid exactly over the node's text block. The scene is built
 * with the draft text, so the node grows live and committing causes no jump.
 */
export function InlineEditor({ n, viewport: vp, value, onChange, selectAll, onCommit, onCancel }: Props) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const done = useRef(false)

  useLayoutEffect(() => {
    const el = ref.current!
    el.focus({ preventScroll: true })
    if (selectAll) el.select()
    else el.setSelectionRange(el.value.length, el.value.length)
  }, [selectAll])

  const style = n.style
  const z = vp.zoom
  const center = toScreen(vp, n.node.position)
  const prefixW = n.prefix.length * (badgeSize(style) + BADGE_GAP)
  const textH = n.lines.length * style.fontSize * LINE_HEIGHT

  const commit = (then: AfterCommit) => {
    if (done.current) return
    done.current = true
    onCommit(then)
  }

  return (
    <textarea
      ref={ref}
      className="inline-editor overlay"
      value={value}
      spellCheck
      aria-label="topic text"
      onChange={(e) => onChange(e.target.value)}
      onBlur={() => commit('none')}
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.nativeEvent.isComposing) return
        if (e.key === 'Escape') {
          done.current = true
          onCancel()
        } else if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault()
          commit('none')
        } else if (e.key === 'Tab') {
          e.preventDefault()
          commit('child')
        }
      }}
      style={{
        left: center.x - (n.w * z) / 2 + (style.padX + prefixW) * z,
        top: center.y - (textH * z) / 2,
        width: (n.textWidth + 4) * z,
        height: textH * z,
        font: fontFor(style),
        fontSize: style.fontSize * z,
        lineHeight: LINE_HEIGHT,
        color: n.isCentral && n.depth === 0 ? 'var(--central-text)' : 'var(--fg)',
      }}
    />
  )
}
