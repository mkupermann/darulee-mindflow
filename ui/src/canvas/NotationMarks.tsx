import type { ReactNode } from 'react'
import { fontStack } from './fonts'
import { BAND, symbolBox, type SceneNode } from './scene'

/** Markers that make a shape a BPMN or ArchiMate element: triggers, task types, gateway symbols, layer icons. */
export function NotationMarks({ n, ink, paper }: { n: SceneNode; ink: string; paper: string }) {
  const kind = n.node.kind
  if (!kind) return null
  const { w, h } = n
  const line = { fill: 'none', stroke: ink, strokeWidth: 1.4, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
  const [notation, a, b] = kind.split('.')

  if (notation === 'archimate') {
    const icon = archimateIcon(a, ink, paper)
    // Inside the shape also when it is not a box (a hexagon's top edge is shorter).
    const at = symbolBox(kind, n.style.shape, w, h)
    return icon ? <g transform={`translate(${at ? at.x : w - 20},${at ? at.y : 4})`}>{icon}</g> : null
  }

  if (a === 'pool' || a === 'lane') {
    const fs = n.style.font_size
    return (
      <g pointerEvents="none">
        {a === 'pool' && <line x1={BAND} y1={0} x2={BAND} y2={h} stroke={ink} strokeWidth={n.style.border_width} />}
        <g transform={`translate(${BAND / 2},${h / 2}) rotate(-90)`}>
          {n.text.lines.map((l, i) => (
            <text key={i} textAnchor="middle" y={(i - (n.text.lines.length - 1) / 2) * n.lineHeight + fs * 0.35} fontSize={fs} fontWeight={n.style.font_weight} fontFamily={fontStack(n.style.font_family)} fill={ink}>
              {l.runs.map((r) => r.text).join('')}
            </text>
          ))}
        </g>
      </g>
    )
  }
  if (a === 'annotation') return <path d={`M10,0 H0 V${h} H10`} {...line} />

  // Events: the trigger in the middle; throwing and end events show it filled.
  if (['start', 'intermediate_catch', 'intermediate_throw', 'boundary', 'end'].includes(a)) {
    if (!b) return null
    const filled = a === 'intermediate_throw' || a === 'end'
    const s = Math.min(w, h) * 0.5
    return <g transform={`translate(${(w - s) / 2},${(h - s) / 2}) scale(${s / 16})`}>{trigger(b, filled, ink, paper)}</g>
  }

  if (a === 'gateway') {
    const s = Math.min(w, h) * 0.44
    return <g transform={`translate(${(w - s) / 2},${(h - s) / 2}) scale(${s / 16})`}>{gateway(b, ink, paper)}</g>
  }

  const marks: ReactNode[] = []
  if (a === 'task' && b) marks.push(<g key="t" transform="translate(6,6)">{taskIcon(b, ink, paper)}</g>)
  if (a === 'subprocess') {
    marks.push(
      <g key="s" transform={`translate(${w / 2 - 7},${h - 16})`}>
        <rect width={14} height={14} fill={paper} stroke={ink} strokeWidth={1.2} />
        <path d="M7,3 V11 M3,7 H11" {...line} />
      </g>,
    )
  }
  return marks.length ? <g pointerEvents="none">{marks}</g> : null
}

/** The symbol inside an event or gateway (16 × 16), for the palette. */
export function KindMark({ kind, ink, paper }: { kind: string; ink: string; paper: string }) {
  const [, a, b] = kind.split('.')
  if (!b) return null
  if (a === 'gateway') return <>{gateway(b, ink, paper)}</>
  if (a === 'task') return <>{taskIcon(b, ink, paper)}</>
  return <>{trigger(b, a === 'intermediate_throw' || a === 'end', ink, paper)}</>
}

/** 16 × 16 trigger symbols. */
function trigger(t: string, filled: boolean, ink: string, paper: string): ReactNode {
  const stroke = { stroke: ink, strokeWidth: 1.3, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const }
  const body = filled ? ink : paper
  const inner = filled ? paper : ink
  switch (t) {
    case 'message':
      return (
        <>
          <rect x={1} y={3} width={14} height={10} fill={body} {...stroke} />
          <path d="M1,3 L8,9 L15,3" fill="none" stroke={inner} strokeWidth={1.3} strokeLinejoin="round" />
        </>
      )
    case 'timer':
      return (
        <>
          <circle cx={8} cy={8} r={7} fill={paper} {...stroke} />
          <path d="M8,8 V3.5 M8,8 L11,9.5" fill="none" {...stroke} />
        </>
      )
    case 'error':
      return <path d="M2,14 L5.5,3 L9.5,9 L14,2 L10.5,13 L6.5,7 Z" fill={body} {...stroke} />
    case 'signal':
      return <path d="M8,1.5 L15,14 H1 Z" fill={body} {...stroke} />
    case 'conditional':
      return (
        <>
          <rect x={2.5} y={1} width={11} height={14} fill={paper} {...stroke} />
          <path d="M5,4.5 H11 M5,8 H11 M5,11.5 H11" fill="none" stroke={ink} strokeWidth={1.1} />
        </>
      )
    case 'escalation':
      return <path d="M8,1 L14,15 L8,9 L2,15 Z" fill={body} {...stroke} />
    case 'terminate':
      return <circle cx={8} cy={8} r={7.5} fill={ink} />
    default:
      return null
  }
}

function gateway(t: string, ink: string, paper: string): ReactNode {
  const bold = { fill: 'none', stroke: ink, strokeWidth: 2.6, strokeLinecap: 'round' as const }
  switch (t) {
    case 'exclusive':
      return <path d="M3,2 L13,14 M13,2 L3,14" {...bold} />
    case 'parallel':
      return <path d="M8,1 V15 M1,8 H15" {...bold} />
    case 'inclusive':
      return <circle cx={8} cy={8} r={6.5} {...bold} />
    case 'complex':
      return <path d="M8,1 V15 M1,8 H15 M3,3 L13,13 M13,3 L3,13" {...bold} strokeWidth={2} />
    case 'event_based':
      return (
        <>
          <circle cx={8} cy={8} r={8.5} fill={paper} stroke={ink} strokeWidth={1} />
          <circle cx={8} cy={8} r={6.5} fill="none" stroke={ink} strokeWidth={1} />
          <path d="M8,3.6 L12.4,6.8 L10.7,12 H5.3 L3.6,6.8 Z" fill="none" stroke={ink} strokeWidth={1.1} strokeLinejoin="round" />
        </>
      )
    default:
      return null
  }
}

/** 16 × 16 task type symbols (top left of the task). */
function taskIcon(t: string, ink: string, paper: string): ReactNode {
  const s = { fill: 'none', stroke: ink, strokeWidth: 1.2, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const }
  switch (t) {
    case 'user':
      return (
        <>
          <circle cx={8} cy={5} r={3} {...s} />
          <path d="M2,15 C2,10.5 5,9.5 8,9.5 C11,9.5 14,10.5 14,15" {...s} />
        </>
      )
    case 'service':
      return (
        <>
          <path d="M8,1.5 L9.2,3.6 L11.6,3 L12.2,5.4 L14.5,6.4 L13.2,8.5 L14.5,10.6 L12.2,11.6 L11.6,14 L9.2,13.4 L8,15.5 L6.8,13.4 L4.4,14 L3.8,11.6 L1.5,10.6 L2.8,8.5 L1.5,6.4 L3.8,5.4 L4.4,3 L6.8,3.6 Z" {...s} />
          <circle cx={8} cy={8.5} r={2.3} {...s} />
        </>
      )
    case 'script':
      return (
        <>
          <path d="M4,1.5 H13 C11,4 11,6 12.5,8.5 C14,11 13.5,13 12,14.5 H3 C4.5,13 5,11 3.5,8.5 C2,6 2.5,3.5 4,1.5 Z" {...s} />
          <path d="M5.5,5 H10 M5.5,8 H10.5 M6,11 H11" {...s} strokeWidth={0.9} />
        </>
      )
    case 'send':
      return (
        <>
          <rect x={1} y={3} width={14} height={10} fill={ink} stroke={ink} strokeWidth={1.2} />
          <path d="M1,3 L8,9 L15,3" fill="none" stroke={paper} strokeWidth={1.2} />
        </>
      )
    case 'receive':
      return (
        <>
          <rect x={1} y={3} width={14} height={10} {...s} />
          <path d="M1,3 L8,9 L15,3" {...s} />
        </>
      )
    case 'manual':
      return <path d="M1.5,6 C1.5,4.5 3,4 4.5,4 H9.5 C10.5,4 10.5,5.6 9.5,5.6 H6.5 H13.5 C14.6,5.6 14.6,7.3 13.5,7.3 H9 H14 C15.1,7.3 15.1,9 14,9 H9 H13.3 C14.4,9 14.4,10.7 13.3,10.7 H9 H12 C13,10.7 13,12.4 12,12.4 H4.5 C3,12.4 1.5,11.5 1.5,10 Z" {...s} />
    case 'business_rule':
      return (
        <>
          <rect x={1} y={2.5} width={14} height={11} {...s} />
          <rect x={1} y={2.5} width={14} height={3.2} fill={ink} stroke="none" />
          <path d="M1,9.5 H15 M5.5,5.7 V13.5" {...s} strokeWidth={0.9} />
        </>
      )
    default:
      return null
  }
}

/** 16 × 16 symbol for an ArchiMate element type (top right of the box). */
function archimateIcon(type: string, ink: string, paper: string): ReactNode {
  const s = { fill: 'none', stroke: ink, strokeWidth: 1.1, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const }
  const ends = (suffix: string) => type.endsWith(suffix)
  if (ends('Actor')) return <path d="M8,1.5 a2,2 0 1,0 0.01,0 M8,5.5 V10.5 M4,7.5 H12 M8,10.5 L4.5,15 M8,10.5 L11.5,15" {...s} />
  if (type === 'Stakeholder' || ends('Role')) return <path d="M5,3.5 H12 M5,12.5 H12 M5,3.5 a3,4.5 0 0,0 0,9 M12,3.5 a3,4.5 0 0,1 0,9 a3,4.5 0 0,1 0,-9" {...s} />
  if (ends('Collaboration')) return <path d="M6,3.5 a4.5,4.5 0 1,0 0.01,0 M10,3.5 a4.5,4.5 0 1,0 0.01,0" {...s} />
  if (ends('Interface')) return <path d="M1,8 H7 M11,4 a4,4 0 1,0 0.01,0" {...s} />
  if (ends('Process') || type === 'ValueStream') return <path d="M1,5.5 H9 V2.5 L15,8 L9,13.5 V10.5 H1 Z" {...s} />
  if (ends('Function') || type === 'Capability') return <path d="M2,14 V6 L8,2 L14,6 V14 L8,10 Z" {...s} />
  if (ends('Interaction')) return <path d="M7,3 a5,5 0 0,0 0,10 Z M9,3 a5,5 0 0,1 0,10 Z" {...s} />
  if (ends('Event')) return <path d="M1.5,3 H11 a4,5 0 0,1 0,10 H1.5 a3,5 0 0,0 0,-10 Z" {...s} />
  if (ends('Service')) return <rect x={1} y={4} width={14} height={8} rx={4} {...s} />
  if (type === 'ApplicationComponent')
    return (
      <>
        <rect x={4} y={2} width={11} height={12} {...s} />
        <rect x={1.5} y={4.5} width={5} height={2.5} fill={paper} stroke={ink} strokeWidth={1.1} />
        <rect x={1.5} y={9} width={5} height={2.5} fill={paper} stroke={ink} strokeWidth={1.1} />
      </>
    )
  if (type === 'Node' || type === 'Equipment' || type === 'Facility') return <path d="M1.5,5 H11.5 V14.5 H1.5 Z M1.5,5 L4.5,2 H14.5 L11.5,5 M14.5,2 V11.5 L11.5,14.5" {...s} />
  if (type === 'Device') return <path d="M2.5,3 H13.5 V10.5 H2.5 Z M1,14 L3.5,10.5 M15,14 L12.5,10.5 M1,14 H15" {...s} />
  if (type === 'SystemSoftware') return <path d="M7,4.5 a5,5 0 1,0 0.01,0 M5.5,3.2 a5,5 0 0,1 8.3,5.6" {...s} />
  if (type === 'CommunicationNetwork' || type === 'DistributionNetwork' || type === 'Path') return <path d="M3,8 H13 M3,8 a1.6,1.6 0 1,0 -0.01,0 M13,8 a1.6,1.6 0 1,0 0.01,0" {...s} strokeDasharray={type === 'Path' ? '2 2' : undefined} />
  if (type === 'Goal' || type === 'Outcome') return <path d="M8,2 a6,6 0 1,0 0.01,0 M8,5 a3,3 0 1,0 0.01,0 M8,7.6 a0.5,0.5 0 1,0 0.01,0" {...s} />
  if (type === 'Driver') return <path d="M8,2.5 a5.5,5.5 0 1,0 0.01,0 M8,1 V15 M1,8 H15 M3,3 L13,13 M13,3 L3,13" {...s} strokeWidth={0.9} />
  if (type === 'Assessment') return <path d="M9.5,2 a4.5,4.5 0 1,0 0.01,0 M6.3,9.7 L2,14" {...s} />
  if (type === 'Principle') return <path d="M2,2 Q8,3.5 14,2 Q12.5,8 14,14 Q8,12.5 2,14 Q3.5,8 2,2 Z M8,5 V9.5 M8,11.5 V11.6" {...s} />
  if (type === 'Requirement' || type === 'Constraint') return <path d={`M4.5,3.5 H15 L11.5,12.5 H1 Z${type === 'Constraint' ? ' M7,3.5 L3.5,12.5' : ''}`} {...s} />
  if (type === 'Value') return <ellipse cx={8} cy={8} rx={7} ry={4.5} {...s} />
  if (type === 'Meaning') return <path d="M4.5,12.5 a3,3 0 0,1 -0.5,-6 a3.5,3.5 0 0,1 6.5,-1.5 a3,3 0 0,1 2,7.5 Z" {...s} />
  if (type === 'Location') return <path d="M8,15 C4,10 3,8.5 3,6.5 a5,5 0 0,1 10,0 C13,8.5 12,10 8,15 Z M8,5 a1.6,1.6 0 1,0 0.01,0" {...s} />
  if (type === 'Product') return <path d="M1.5,3 H14.5 V13 H1.5 Z M1.5,6 H8.5 V3" {...s} />
  if (type === 'Contract') return <path d="M1.5,3 H14.5 V13 H1.5 Z M1.5,6 H14.5 M1.5,10 H14.5" {...s} />
  if (type === 'Representation' || type === 'Deliverable') return <path d="M1.5,3 H14.5 V11.5 Q11,9.5 8,11.5 Q5,13.5 1.5,11.5 Z" {...s} />
  if (type === 'Artifact') return <path d="M3,1.5 H10 L13,4.5 V14.5 H3 Z M10,1.5 V4.5 H13" {...s} />
  if (type === 'Material') return <path d="M4.5,2.5 H11.5 L15,8 L11.5,13.5 H4.5 L1,8 Z" {...s} />
  if (type === 'Resource') return <path d="M1.5,4.5 H12.5 V11.5 H1.5 Z M12.5,6.5 H14.5 V9.5 H12.5 M4,6.5 V9.5 M6.5,6.5 V9.5 M9,6.5 V9.5" {...s} />
  if (type === 'CourseOfAction') return <path d="M9.5,3.5 a4,4 0 1,0 0.01,0 M9.5,6 a1.5,1.5 0 1,0 0.01,0 M1,13.5 Q1.5,9.5 5,8.5 M5,8.5 L3,7.8 M5,8.5 L4.2,10.5" {...s} />
  if (type === 'WorkPackage') return <path d="M8,3 a5,5 0 1,0 5,5 M13,8 L11,6.5 M13,8 L14.8,6.3" {...s} />
  if (type === 'Plateau') return <path d="M5,4 H15 M3,8 H13 M1,12 H11" {...s} strokeWidth={1.6} />
  if (type === 'Gap') return <path d="M8,2.5 a5.5,5.5 0 1,0 0.01,0 M1,6.5 H15 M1,9.5 H15" {...s} />
  if (ends('Object')) return <path d="M1.5,3 H14.5 V13 H1.5 Z M1.5,6 H14.5" {...s} />
  return null
}
