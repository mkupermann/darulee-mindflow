import { api, newId } from '../api'
import type { Attachment } from '../generated/Attachment'
import { extensionOf } from './attach'

export type RecordKind = 'audio' | 'video' | 'screen'

/** Container formats to try, best first; what the web view supports is checked at run time. */
const CANDIDATES: Record<'audio' | 'video', string[]> = {
  audio: ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/ogg'],
  video: ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4;codecs=avc1,mp4a', 'video/mp4'],
}

/** The first container format this web view can record, or null. */
export function pickMime(kind: RecordKind, supported: (mime: string) => boolean = (m) => MediaRecorder.isTypeSupported(m)): string | null {
  return CANDIDATES[kind === 'audio' ? 'audio' : 'video'].find((m) => supported(m)) ?? null
}

/** Whether this web view can record at all (APIs present). */
export function canRecord(kind: RecordKind): boolean {
  if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices) return false
  return kind === 'screen' ? typeof navigator.mediaDevices.getDisplayMedia === 'function' : typeof navigator.mediaDevices.getUserMedia === 'function'
}

export function recordingName(kind: RecordKind, at: Date, extension: string): string {
  const p = (n: number) => String(n).padStart(2, '0')
  const stamp = `${at.getFullYear()}-${p(at.getMonth() + 1)}-${p(at.getDate())} ${p(at.getHours())}-${p(at.getMinutes())}`
  const label = { audio: 'Tonaufnahme', video: 'Videoaufnahme', screen: 'Bildschirmaufnahme' }[kind]
  return `${label} ${stamp}.${extension}`
}

export interface Recorder {
  kind: RecordKind
  startedAt: number
  /** Live stream, for a preview. */
  stream: MediaStream
  /** Stops and returns the finished attachment (stored in the document). */
  stop: () => Promise<Attachment>
  /** Stops and throws the recording away. */
  cancel: () => Promise<void>
  /** Called when the recording ends by itself (e.g. screen sharing stopped in the system). */
  onEnded: (() => void) | null
}

/** How often a chunk is handed to the core (ms). */
const CHUNK_MS = 1000

async function getStream(kind: RecordKind): Promise<MediaStream> {
  const md = navigator.mediaDevices
  if (kind === 'audio') return md.getUserMedia({ audio: true })
  if (kind === 'video') return md.getUserMedia({ audio: true, video: { width: { ideal: 1280 }, height: { ideal: 720 } } })
  const screen = await md.getDisplayMedia({ video: true, audio: true })
  // Narration over the screen recording, if a microphone is allowed.
  try {
    const mic = await md.getUserMedia({ audio: true })
    if (!screen.getAudioTracks().length) {
      mic.getAudioTracks().forEach((t) => screen.addTrack(t))
    } else {
      mic.getTracks().forEach((t) => t.stop())
    }
  } catch {
    // Without microphone the screen is recorded silently.
  }
  return screen
}

/**
 * Starts recording. Chunks are streamed to the core while recording (written
 * to a temporary file there), so long recordings do not fill the memory.
 */
export async function startRecording(kind: RecordKind): Promise<Recorder> {
  const mime = pickMime(kind)
  if (!mime) throw new Error('unsupported')
  const stream = await getStream(kind)
  const extension = extensionOf('', mime)
  let id: string
  try {
    id = await api.beginRecording(extension)
  } catch (e) {
    stream.getTracks().forEach((t) => t.stop())
    throw e
  }
  const rec = new MediaRecorder(stream, { mimeType: mime })
  // Chunks are sent strictly in order.
  let queue: Promise<unknown> = Promise.resolve()
  let failed: unknown = null
  rec.ondataavailable = (e) => {
    if (!e.data.size) return
    queue = queue.then(() => api.appendRecording(id, e.data)).catch((err) => (failed = err))
  }
  const stopped = new Promise<void>((resolve) => (rec.onstop = () => resolve()))
  const startedAt = Date.now()
  const end = async () => {
    if (rec.state !== 'inactive') rec.stop()
    await stopped
    stream.getTracks().forEach((t) => t.stop())
    await queue
  }
  const video = stream.getVideoTracks()[0]?.getSettings()
  const recorder: Recorder = {
    kind,
    startedAt,
    stream,
    onEnded: null,
    stop: async () => {
      const duration = Date.now() - startedAt
      await end()
      if (failed) {
        await api.cancelRecording(id).catch(() => {})
        throw failed
      }
      const { asset, size } = await api.finishRecording(id)
      const name = recordingName(kind, new Date(startedAt), extension)
      return {
        id: newId(),
        kind: kind === 'audio' ? 'audio' : 'video',
        asset,
        file_name: name,
        mime_type: mime.split(';')[0],
        size,
        duration_ms: duration,
        width: video?.width ?? null,
        height: video?.height ?? null,
      }
    },
    cancel: async () => {
      await end()
      await api.cancelRecording(id).catch(() => {})
    },
  }
  // Stopping the share in the system's own UI ends the recording.
  stream.getVideoTracks()[0]?.addEventListener('ended', () => recorder.onEnded?.())
  rec.start(CHUNK_MS)
  return recorder
}

export function formatClock(ms: number): string {
  const s = Math.floor(ms / 1000)
  const p = (n: number) => String(n).padStart(2, '0')
  return s >= 3600 ? `${Math.floor(s / 3600)}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}` : `${p(Math.floor(s / 60))}:${p(s % 60)}`
}
