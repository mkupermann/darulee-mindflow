import { useLayoutEffect, useRef } from 'react'
import { css } from './color'
import { fontStack } from './fonts'
import { textBox, type SceneNode } from './scene'
import { toScreen, type Viewport } from './viewport'

export type AfterCommit = 'none' | 'child' | 'sibling'

/** Formatting shortcuts available while editing. */
export type TextFormatKey = 'bold' | 'italic' | 'underline' | 'strike'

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
  /** Format the selected characters (Unicode scalar offsets). */
  onFormat: (start: number, end: number, key: TextFormatKey) => void
}

/** UTF-16 offset (DOM selection) → Unicode scalar offset (core). */
const toCharIndex = (text: string, utf16: number) => Array.from(text.slice(0, utf16)).length

/**
 * Text editor laid exactly over the node's text block. The scene is built
 * with the draft text, so the node grows live and committing causes no jump.
 */
export function InlineEditor({ n, viewport: vp, value, onChange, selectAll, onCommit, onCancel, onFormat }: Props) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const done = useRef(false)

  useLayoutEffect(() => {
    const el = ref.current!
    el.focus({ preventScroll: true })
    if (selectAll) el.select()
    else el.setSelectionRange(el.value.length, el.value.length)
  }, [selectAll])

  const s = n.style
  const z = vp.zoom
  const origin = toScreen(vp, { x: n.node.position.x - n.w / 2, y: n.node.position.y - n.h / 2 })
  const tb = textBox(n)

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
        const mod = e.metaKey || e.ctrlKey
        const key = e.key.toLowerCase()
        const format: TextFormatKey | null = !mod
          ? null
          : key === 'b'
            ? 'bold'
            : key === 'i'
              ? 'italic'
              : key === 'u'
                ? 'underline'
                : key === 'x' && e.shiftKey
                  ? 'strike'
                  : null
        if (format) {
          e.preventDefault()
          const el = e.currentTarget
          const start = toCharIndex(value, el.selectionStart)
          const end = toCharIndex(value, el.selectionEnd)
          if (end > start) onFormat(start, end, format)
          return
        }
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
        left: origin.x + tb.left * z,
        top: origin.y + tb.top * z,
        width: (Math.max(tb.areaW, n.text.width) + 4) * z,
        height: tb.textH * z,
        fontFamily: fontStack(s.font_family),
        fontWeight: s.font_weight,
        fontStyle: s.italic ? 'italic' : 'normal',
        fontSize: s.font_size * z,
        lineHeight: s.line_height,
        textAlign: s.text_align,
        color: css(s.text_color),
      }}
    />
  )
}
