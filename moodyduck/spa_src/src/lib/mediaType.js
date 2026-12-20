// File types for attachments whose stored type is missing or generic.
//
// Attachments encrypted by staging before MD-49 were saved with a v1 payload
// whose plaintext `mime` is always application/octet-stream, so images showed
// up as plain files. The real type is read from the decrypted bytes, and the
// payload is rewritten as v2, which keeps the type encrypted.

import { apiFetch, b64encode } from '@/keystore/util'

const GENERIC = 'application/octet-stream'

export function isGenericMime(mime) {
  return !mime || mime === GENERIC
}

// v1 payloads with no useful type: the ones staging wrote before MD-49.
export function needsTypeRepair(ep) {
  return ep?.v === 1 && !!ep.iv && isGenericMime(ep.mime)
}

function ascii(bytes, start, end) {
  return String.fromCharCode(...bytes.subarray(start, end))
}

function startsWith(bytes, signature, offset = 0) {
  return signature.every((b, i) => bytes[offset + i] === b)
}

// ISO base media files (MP4, MOV, HEIC, AVIF) name their kind in the `ftyp` box.
const FTYP_BRANDS = {
  heic: 'image/heic', heix: 'image/heic', hevc: 'image/heic', heim: 'image/heic', heis: 'image/heic',
  mif1: 'image/heif', msf1: 'image/heif',
  avif: 'image/avif', avis: 'image/avif',
  'qt  ': 'video/quicktime',
}

/**
 * The media type of `bytes` from their first bytes, or null if unknown.
 * Only recognises a fixed list of image, video and PDF formats. It never
 * returns a type a browser would run as a page (HTML, SVG): blob URLs share
 * the app's origin.
 */
export function sniffMime(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input)
  if (bytes.length < 12) return null
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png'
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return 'image/jpeg'
  if (ascii(bytes, 0, 6) === 'GIF87a' || ascii(bytes, 0, 6) === 'GIF89a') return 'image/gif'
  if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 12) === 'WEBP') return 'image/webp'
  if (ascii(bytes, 0, 5) === '%PDF-') return 'application/pdf'
  if (startsWith(bytes, [0x1a, 0x45, 0xdf, 0xa3])) return 'video/webm'
  if (ascii(bytes, 4, 8) === 'ftyp') return FTYP_BRANDS[ascii(bytes, 8, 12)] ?? 'video/mp4'
  return null
}

/** The stored type unless it is generic, then the sniffed one, else generic. */
export function resolveMime(mime, bytes) {
  if (!isGenericMime(mime)) return mime
  return sniffMime(bytes) ?? GENERIC
}

/**
 * A v2 attachment payload: the file's IV plus encrypted metadata
 * ({ mime, private, name }), as uploads write it.
 */
export async function v2Payload(dataKey, fileIv, meta) {
  const metaIv = crypto.getRandomValues(new Uint8Array(12))
  const metaCt = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: metaIv },
    dataKey,
    new TextEncoder().encode(JSON.stringify(meta)),
  )
  return { v: 2, iv: fileIv, meta_iv: b64encode(metaIv), meta_ct: b64encode(metaCt) }
}

const repairing = new Set()

/**
 * Rewrites a v1 attachment payload with a generic type as v2 with `mime`.
 * Only the payload changes; the file and its IV stay as they are. Runs at
 * most once per attachment and session, never throws, and does nothing if
 * `mime` is still generic. The entry is bumped on the server, so every
 * device picks up the new payload on its next sync.
 *
 * @param {'status'|'dream'} ownerType
 */
export async function repairAttachmentType(ownerType, att, mime, dataKey) {
  const ep = att?.encrypted_payload
  if (!ownerType || !dataKey || isGenericMime(mime) || !needsTypeRepair(ep)) return
  const key = `${ownerType}:${att.id}`
  if (repairing.has(key)) return
  repairing.add(key)
  try {
    const payload = await v2Payload(dataKey, ep.iv, { mime, private: false })
    const form = new FormData()
    form.append('encrypted_payload', JSON.stringify(payload))
    const res = await apiFetch('PATCH', `/api/media/${ownerType}/${att.id}/`, form)
    if (!res.ok) console.warn('[media] type repair failed for', key, res.status)
  } catch (e) {
    console.warn('[media] type repair failed for', key, e)
  }
}
