// How the pen feels while writing: a stabilizer that calms the hand without
// rounding the letters, the tilt of the pen, and a short look ahead so the
// line keeps up with the tip. Everything here works from standard pointer
// events, so it behaves the same with Apple Pencil (iPad), Windows Ink and
// macOS tablets; what a device does not report is simply left out.

import type { StrokeTool } from '../generated/StrokeTool'

/**
 * The 1€ filter (Casiez, Roussel, Vogel, CHI 2012): a low-pass filter whose
 * cut-off rises with speed. Slow movement (where the hand trembles) is
 * smoothed strongly, fast movement (a quick letter) hardly lags.
 */
export class OneEuro {
  private x: number | null = null
  private dx = 0
  private t = 0
  /** Cut-off at rest in Hz; lower is calmer. */
  private readonly minCutoff: number
  /** How fast the cut-off rises with speed. */
  private readonly beta: number
  private readonly dCutoff: number

  constructor(minCutoff: number, beta: number, dCutoff = 1) {
    this.minCutoff = minCutoff
    this.beta = beta
    this.dCutoff = dCutoff
  }

  private static alpha(cutoff: number, dt: number): number {
    const tau = 1 / (2 * Math.PI * cutoff)
    return 1 / (1 + tau / dt)
  }

  /** The filtered value of `x` at time `tMs` (milliseconds). */
  filter(x: number, tMs: number): number {
    if (this.x === null) {
      this.x = x
      this.t = tMs
      return x
    }
    // Events with the same time stamp (coalesced) count as a millisecond apart.
    const dt = Math.max(1, tMs - this.t) / 1000
    this.t = tMs
    const rawDx = (x - this.x) / dt
    this.dx += OneEuro.alpha(this.dCutoff, dt) * (rawDx - this.dx)
    const cutoff = this.minCutoff + this.beta * Math.abs(this.dx)
    this.x += OneEuro.alpha(cutoff, dt) * (x - this.x)
    return this.x
  }
}

export type Stabilizer = 'off' | 'light' | 'strong'
export const STABILIZERS: Stabilizer[] = ['off', 'light', 'strong']

/** A pair of filters for x and y, in screen pixels; `null` when switched off. */
export function stabilizer(level: Stabilizer): { x: OneEuro; y: OneEuro } | null {
  if (level === 'off') return null
  const [minCutoff, beta] = level === 'light' ? [3, 0.02] : [1.2, 0.008]
  return { x: new OneEuro(minCutoff, beta), y: new OneEuro(minCutoff, beta) }
}

/**
 * How far the pen leans, from 0 (upright) to 1 (flat on the paper), or
 * `null` when the device does not say. Safari reports `altitudeAngle`
 * (π/2 is upright); the others report `tiltX`/`tiltY` in degrees.
 */
export function tiltOf(ev: { pointerType: string; tiltX?: number; tiltY?: number; altitudeAngle?: number }): number | null {
  if (ev.pointerType !== 'pen') return null
  if (typeof ev.altitudeAngle === 'number' && ev.altitudeAngle > 0 && ev.altitudeAngle < Math.PI / 2) {
    return 1 - ev.altitudeAngle / (Math.PI / 2)
  }
  const tx = ev.tiltX ?? 0
  const ty = ev.tiltY ?? 0
  if (!tx && !ty) return null
  const rad = (d: number) => (Math.max(-89, Math.min(89, d)) * Math.PI) / 180
  // Angle from the vertical, from the two plane angles.
  const fromVertical = Math.atan(Math.hypot(Math.tan(rad(tx)), Math.tan(rad(ty))))
  return Math.min(1, fromVertical / (Math.PI / 2))
}

/**
 * Pressure with the tilt worked in, as the stroke stores only pressure:
 * a pencil or crayon laid flat shades broadly, a brush spreads, a fountain
 * pen and the others ignore the tilt (their nib does not change).
 */
export function withTilt(tool: StrokeTool, pressure: number, tilt: number | null): number {
  if (tilt === null) return pressure
  // Below about 25° from the vertical the hand is just holding the pen.
  const lean = Math.max(0, (tilt - 0.28) / 0.72)
  const spread = tool === 'pencil' || tool === 'crayon' ? 0.9 : tool === 'brush' ? 0.5 : 0
  return Math.min(1, pressure * (1 + spread * lean))
}

/**
 * Where the pen will be in a moment, from the last positions (flat triples
 * `x, y, pressure`, screen units): the last step continued once, at most
 * `limit` long. Only for the preview; the stored stroke has the real points.
 */
export function predict(points: ArrayLike<number>, limit: number): number[] {
  const n = Math.floor(points.length / 3)
  if (n < 3) return []
  const at = (i: number) => [points[i * 3], points[i * 3 + 1], points[i * 3 + 2]]
  const [x2, y2, p2] = at(n - 1)
  const [x0, y0] = at(n - 3)
  // Average of the last two steps: one jittery step does not throw the guess.
  let dx = (x2 - x0) / 2
  let dy = (y2 - y0) / 2
  const len = Math.hypot(dx, dy)
  if (len < 0.5) return []
  if (len > limit) {
    dx *= limit / len
    dy *= limit / len
  }
  return [x2 + dx, y2 + dy, p2]
}

/** Tools that write; marker and airbrush highlight and go onto the sheet. */
export function writes(tool: StrokeTool): boolean {
  return tool !== 'marker' && tool !== 'airbrush'
}

/** How long the pen must rest at the end of a stroke to straighten it (ms). */
export const HOLD_MS = 450
/** How far the pen may drift while resting (screen pixels). */
export const HOLD_DRIFT = 4

/**
 * Which way the pen points on the paper, in degrees (0 = to the right,
 * clockwise), or null when the device does not say: `azimuthAngle` in
 * Safari (iPad), else worked out from `tiltX`/`tiltY` (Windows Ink, Chromium).
 */
export function azimuthOf(ev: { pointerType: string; tiltX?: number; tiltY?: number; azimuthAngle?: number }): number | null {
  if (ev.pointerType !== 'pen') return null
  if (typeof ev.azimuthAngle === 'number' && Number.isFinite(ev.azimuthAngle)) return (ev.azimuthAngle * 180) / Math.PI
  const tx = ev.tiltX ?? 0
  const ty = ev.tiltY ?? 0
  if (!tx && !ty) return null
  return (Math.atan2(Math.tan((ty * Math.PI) / 180), Math.tan((tx * Math.PI) / 180)) * 180) / Math.PI
}

/**
 * The tip a stroke starts with: the pen's own, turned so that its broad
 * side lies across the barrel when the tip follows the pen and the device
 * reports where the pen points.
 */
export function tipFor(pen: unknown, ev: { pointerType: string; tiltX?: number; tiltY?: number; azimuthAngle?: number }): { angle: number; roundness: number } | null {
  if (!pen || typeof pen !== 'object') return null
  const p = pen as { nib?: { angle: number; roundness: number } | null; nibFollows?: boolean }
  if (!p.nib) return null
  if (!p.nibFollows) return p.nib
  const az = azimuthOf(ev)
  if (az === null) return p.nib
  const angle = (((az + 90) % 180) + 180) % 180
  return { angle: Math.round(angle * 10) / 10, roundness: p.nib.roundness }
}
