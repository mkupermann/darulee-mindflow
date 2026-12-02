import type { Sheet } from '../generated/Sheet'
import { nodeRect, type Scene, type SceneNode } from './scene'
import type { Vec } from './viewport'

export type Direction = 'left' | 'right' | 'up' | 'down'

const DIRS: Record<Direction, Vec> = {
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
}

/**
 * Nearest visible node in a direction. Candidates must lie within a 45° cone;
 * sideways distance counts double so the "obvious" neighbour wins.
 */
export function neighbour(scene: Scene, fromId: string, dir: Direction): string | null {
  const from = scene.nodes.get(fromId)
  if (!from) return null
  const d = DIRS[dir]
  let best: string | null = null
  let bestScore = Infinity
  for (const n of scene.order) {
    if (n.id === fromId || n.hidden) continue
    const vx = n.node.position.x - from.node.position.x
    const vy = n.node.position.y - from.node.position.y
    const along = vx * d.x + vy * d.y
    const across = Math.abs(vx * d.y - vy * d.x)
    if (along <= 0 || across > along * 1.2) continue
    const score = along + 2 * across
    if (score < bestScore) {
      bestScore = score
      best = n.id
    }
  }
  return best
}

export const BRANCH_GAP_X = 72
export const SIBLING_GAP_Y = 18

/** Which side of its parent a node grows towards: 1 = right, -1 = left. */
export function sideOf(scene: Scene, n: SceneNode): number {
  const parentId = n.node.parent
  if (!parentId) return 1
  const p = scene.nodes.get(parentId)
  if (!p) return 1
  return n.node.position.x >= p.node.position.x ? 1 : -1
}

/** Position for a new last child of `parentId` with the given size. */
export function placeChild(scene: Scene, sheet: Sheet, parentId: string, size: { w: number; h: number }): Vec {
  const parent = scene.nodes.get(parentId)!
  const children = sheet.nodes[parentId].children.map((c) => scene.nodes.get(c)!).filter(Boolean)

  let side: number
  if (parent.depth === 0 && parent.isCentral) {
    // Balance the central topic: grow on the side with fewer branches.
    const right = children.filter((c) => c.node.position.x >= parent.node.position.x).length
    side = right <= children.length - right ? 1 : -1
  } else {
    side = sideOf(scene, parent)
  }

  const x = parent.node.position.x + side * (parent.w / 2 + BRANCH_GAP_X + size.w / 2)
  const sameSide = children.filter((c) => (c.node.position.x >= parent.node.position.x ? 1 : -1) === side)
  if (sameSide.length === 0) return { x, y: parent.node.position.y }
  const lowest = sameSide.reduce((a, b) => (nodeRect(a).y + a.h > nodeRect(b).y + b.h ? a : b))
  // Align with the near edge of the existing children, below the lowest one.
  const last = sameSide[sameSide.length - 1]
  const nearEdge = last.node.position.x - (side * last.w) / 2
  return {
    x: nearEdge + (side * size.w) / 2,
    y: nodeRect(lowest).y + lowest.h + SIBLING_GAP_Y + size.h / 2,
  }
}

/** Position for a new sibling directly below `id`, aligned on the same edge. */
export function placeSiblingBelow(scene: Scene, id: string, size: { w: number; h: number }): Vec {
  const n = scene.nodes.get(id)!
  const side = sideOf(scene, n)
  const edge = n.node.position.x - (side * n.w) / 2
  return {
    x: edge + (side * size.w) / 2,
    y: n.node.position.y + n.h / 2 + SIBLING_GAP_Y + size.h / 2,
  }
}
