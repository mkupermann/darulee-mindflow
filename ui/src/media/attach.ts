import { api, newId } from '../api'
import type { Attachment } from '../generated/Attachment'
import type { AttachmentKind } from '../generated/AttachmentKind'

export function kindOf(mime: string): AttachmentKind {
  if (mime.startsWith('image/')) return 'image'
  if (mime.startsWith('audio/')) return 'audio'
  if (mime.startsWith('video/')) return 'video'
  return 'file'
}

export function extensionOf(name: string, mime: string): string {
  const fromName = /\.([a-z0-9]{1,10})$/i.exec(name)?.[1]
  if (fromName) return fromName.toLowerCase()
  const fromMime: Record<string, string> = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/gif': 'gif',
    'image/webp': 'webp',
    'image/svg+xml': 'svg',
    'audio/webm': 'webm',
    'audio/ogg': 'ogg',
    'audio/mp4': 'm4a',
    'video/webm': 'webm',
    'video/mp4': 'mp4',
  }
  return fromMime[mime.split(';')[0]] ?? 'bin'
}

/** Pixel size of an image or video, or duration of audio/video; failures are not fatal. */
async function probe(file: Blob, kind: AttachmentKind): Promise<Pick<Attachment, 'width' | 'height' | 'duration_ms'>> {
  const empty = { width: null, height: null, duration_ms: null }
  if (kind === 'image') {
    try {
      const bmp = await createImageBitmap(file)
      const out = { ...empty, width: bmp.width, height: bmp.height }
      bmp.close()
      return out
    } catch {
      return empty
    }
  }
  if (kind === 'audio' || kind === 'video') {
    const url = URL.createObjectURL(file)
    try {
      const el = document.createElement(kind)
      el.preload = 'metadata'
      el.src = url
      await new Promise<void>((resolve) => {
        el.onloadedmetadata = () => resolve()
        el.onerror = () => resolve()
        setTimeout(resolve, 3000)
      })
      const duration = Number.isFinite(el.duration) ? Math.round(el.duration * 1000) : null
      const video = el as HTMLVideoElement
      return { width: video.videoWidth || null, height: video.videoHeight || null, duration_ms: duration }
    } finally {
      URL.revokeObjectURL(url)
    }
  }
  return empty
}

/** Stores a file in the document and describes it as an attachment (not yet attached). */
export async function prepareAttachment(file: File | Blob, name = (file as File).name || 'datei'): Promise<Attachment> {
  const mime = file.type || 'application/octet-stream'
  const kind = kindOf(mime)
  const [asset, meta] = await Promise.all([api.addAsset(file, extensionOf(name, mime)), probe(file, kind)])
  return { id: newId(), kind, asset, file_name: name, mime_type: mime, size: file.size, ...meta }
}

/** Size an image is shown at on a topic: at most 240 × 180, aspect kept. */
export function thumbSize(width: number | null, height: number | null): { w: number; h: number } {
  const w = width || 160
  const h = height || 120
  const k = Math.min(1, 240 / w, 180 / h)
  return { w: Math.round(w * k), h: Math.round(h * k) }
}
