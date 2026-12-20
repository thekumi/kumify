// Decrypting attachments: metadata only (cheap, no download) or the full file.

import { b64decode } from '@/keystore/util'
import { fetchMedia } from '@/api/client'
import { resolveMime } from '@/lib/mediaType'

const EXT_MIME = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif',
  webp: 'image/webp', heic: 'image/heic', mp4: 'video/mp4', pdf: 'application/pdf',
}

function guessMime(att) {
  const ext = att.name?.split('.').pop()?.toLowerCase() ?? ''
  return EXT_MIME[ext] ?? 'application/octet-stream'
}

const metaCache = new Map()
const blobCache = new Map()

/**
 * { mime, private, name } for an attachment. For v2 payloads this decrypts
 * the small metadata blob only; the file itself is not downloaded.
 */
export async function attachmentMeta(dataKey, att) {
  if (metaCache.has(att.id)) return metaCache.get(att.id)
  const ep = att.encrypted_payload
  let meta = { mime: ep?.mime ?? guessMime(att), private: false, name: att.name }
  if (ep?.v === 2 && dataKey) {
    const bytes = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: new Uint8Array(b64decode(ep.meta_iv)) },
      dataKey, b64decode(ep.meta_ct),
    )
    const m = JSON.parse(new TextDecoder().decode(bytes))
    meta = { mime: m.mime ?? meta.mime, private: !!m.private, name: m.name ?? att.name }
  }
  metaCache.set(att.id, meta)
  return meta
}

/** The decrypted file as a Blob (cached for the session). */
export async function attachmentBlob(dataKey, att) {
  if (blobCache.has(att.id)) return blobCache.get(att.id)
  const promise = (async () => {
    const meta = await attachmentMeta(dataKey, att)
    const res = await fetchMedia(att.url)
    if (!res.ok) throw new Error(`Download failed (${res.status})`)
    const body = await res.arrayBuffer()
    const ep = att.encrypted_payload
    const bytes = ep?.v >= 1 && ep.iv
      ? await crypto.subtle.decrypt({ name: 'AES-GCM', iv: new Uint8Array(b64decode(ep.iv)) }, dataKey, body)
      : body
    // Legacy attachments may carry a generic type; the bytes know better (MD-49)
    const mime = resolveMime(meta.mime, bytes)
    if (mime !== meta.mime) metaCache.set(att.id, { ...meta, mime })
    return new Blob([bytes], { type: mime })
  })()
  blobCache.set(att.id, promise)
  try {
    return await promise
  } catch (e) {
    blobCache.delete(att.id)
    throw e
  }
}
