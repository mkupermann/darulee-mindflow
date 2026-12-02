import { memo, useMemo, useRef } from 'react'
import { t } from '../i18n'
import { contentBounds, nodeRect, type Scene } from './scene'
import { unionRects, visibleWorld, type Viewport } from './viewport'

const W = 184
const H = 120
const PAD = 6

interface Props {
  scene: Scene
  viewport: Viewport
  onViewport: (next: (vp: Viewport) => Viewport) => void
}

/**
 * Overview of the whole sheet with the visible part marked. Click or drag
 * moves the view there.
 */
export const Minimap = memo(function Minimap({ scene, viewport, onViewport }: Props) {
  const ref = useRef<SVGSVGElement>(null)
  const content = useMemo(() => contentBounds(scene), [scene])
  const rects = useMemo(() => scene.order.filter((n) => !n.hidden).map((n) => ({ id: n.id, central: n.isCentral, ...nodeRect(n) })), [scene])
  if (!content) return null
  const view = visibleWorld(viewport)
  const all = unionRects([content, view]) ?? content
  const scale = Math.min((W - 2 * PAD) / Math.max(all.w, 1), (H - 2 * PAD) / Math.max(all.h, 1))
  const ox = PAD + (W - 2 * PAD - all.w * scale) / 2 - all.x * scale
  const oy = PAD + (H - 2 * PAD - all.h * scale) / 2 - all.y * scale

  const moveTo = (clientX: number, clientY: number) => {
    const box = ref.current?.getBoundingClientRect()
    if (!box) return
    const cx = (clientX - box.left - ox) / scale
    const cy = (clientY - box.top - oy) / scale
    onViewport((vp) => ({ ...vp, cx, cy }))
  }

  return (
    <svg
      ref={ref}
      className="minimap overlay"
      width={W}
      height={H}
      role="img"
      aria-label={t('minimap.label')}
      onPointerDown={(e) => {
        e.stopPropagation()
        e.currentTarget.setPointerCapture(e.pointerId)
        moveTo(e.clientX, e.clientY)
      }}
      onPointerMove={(e) => e.buttons === 1 && moveTo(e.clientX, e.clientY)}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <title>{t('minimap.hint')}</title>
      {rects.map((r) => (
        <rect
          key={r.id}
          className={r.central ? 'central' : undefined}
          x={ox + r.x * scale}
          y={oy + r.y * scale}
          width={Math.max(1.5, r.w * scale)}
          height={Math.max(1.5, r.h * scale)}
          rx={1}
        />
      ))}
      <rect className="view" x={ox + view.x * scale} y={oy + view.y * scale} width={view.w * scale} height={view.h * scale} rx={2} />
    </svg>
  )
})
