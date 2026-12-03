// Which topics a command creates or moves. On mind maps these are the ones
// that give way when they land on another topic.

import type { Command } from '../generated/Command'

export function touchedNodes(command: Command | null | undefined, out: string[] = []): string[] {
  if (!command) return out
  switch (command.type) {
    case 'add_node':
    case 'reparent_node':
      out.push(command.node)
      break
    case 'insert_subtree':
      for (const n of command.nodes) out.push(n.id)
      break
    case 'move_nodes':
      for (const m of command.moves) out.push(m.node)
      break
    case 'batch':
      for (const c of command.commands) touchedNodes(c, out)
      break
    default:
  }
  return out
}
