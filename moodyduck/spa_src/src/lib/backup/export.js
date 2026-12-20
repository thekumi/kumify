import { api, fetchMedia } from '@/api/client'
import { resolveMime } from '@/lib/mediaType'
import { b64decode } from '@/keystore/util'
import { ZipWriter } from '@/lib/zip'
import { deriveBackupKey, newKdfParams, seal } from './crypto'
import { DATA_ENTRY, FORMAT, MANIFEST_ENTRY, VERSION, decryptSecret, identityOf } from './format'
import { TYPES } from './types'

const MIME_BY_EXT = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp',
  mp4: 'video/mp4', mov: 'video/quicktime', pdf: 'application/pdf',
}

function guessMime(name) {
  return MIME_BY_EXT[name?.split('.').pop()?.toLowerCase()] ?? 'application/octet-stream'
}

async function decryptAttachment(att, dataKey) {
  const res = await fetchMedia(att.url)
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const body = await res.arrayBuffer()
  const ep = att.encrypted_payload
  if (!(ep?.v >= 1 && ep.iv)) {
    return { bytes: new Uint8Array(body), mime: resolveMime(guessMime(att.name), body), name: att.name, private: false }
  }
  let meta = { mime: ep.mime ?? 'application/octet-stream', private: false }
  if (ep.v === 2) {
    const metaBytes = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: new Uint8Array(b64decode(ep.meta_iv)) }, dataKey, b64decode(ep.meta_ct),
    )
    meta = JSON.parse(new TextDecoder().decode(metaBytes))
  }
  const bytes = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: new Uint8Array(b64decode(ep.iv)) }, dataKey, body)
  return { bytes: new Uint8Array(bytes), mime: resolveMime(meta.mime, bytes), name: meta.name ?? att.name, private: !!meta.private }
}

// Builds a password-encrypted backup of everything the account syncs, plus
// attachments. Returns { blob, summary }.
export async function exportBackup({ ks, password, userId, onProgress = () => {} }) {
  const origin = window.location.origin
  const kdf = newKdfParams()
  const key = await deriveBackupKey(password, kdf)
  const zip = new ZipWriter()
  zip.add(MANIFEST_ENTRY, new TextEncoder().encode(JSON.stringify({
    format: FORMAT, version: VERSION, kdf, created_at: new Date().toISOString(),
  })))

  const summary = { counts: {}, undecryptable: 0, media: 0, mediaFailed: 0 }
  const records = {}
  const pendingMedia = []

  for (const [i, t] of TYPES.entries()) {
    onProgress({ phase: 'records', type: t.type, step: i + 1, steps: TYPES.length })
    const raws = await api.getAll(t.path)
    const out = []
    for (const raw of raws) {
      let secret = null
      if (!t.plaintextOnly) {
        const r = await decryptSecret(ks, raw.encrypted_payload)
        if (!r.ok) { summary.undecryptable++; continue }
        secret = r.secret
      }
      const { encrypted_payload: _ep, attachments, ...plain } = raw
      const rec = { id: raw.id, identity: identityOf(secret, origin, userId, t.type, raw.id), plain, secret }

      if (t.nested) {
        rec.records = []
        for (const r of raw[t.nested.key] ?? []) {
          const d = await decryptSecret(ks, r.encrypted_payload)
          if (!d.ok) { summary.undecryptable++; continue }
          rec.records.push({ parameter_id: r.parameter?.id ?? r.parameter, value: r.value ?? null, secret: d.secret })
        }
        delete rec.plain[t.nested.key]
      }
      if (t.media) {
        for (const att of attachments ?? []) pendingMedia.push({ ownerType: t.type, ownerId: raw.id, att })
      }
      out.push(rec)
    }
    records[t.type] = out
    summary.counts[t.type] = out.length
  }

  const media = []
  for (const [i, m] of pendingMedia.entries()) {
    onProgress({ phase: 'media', step: i + 1, steps: pendingMedia.length })
    try {
      const file = await decryptAttachment(m.att, ks.dataKey)
      const entry = `media/${String(media.length + 1).padStart(6, '0')}.bin`
      zip.add(entry, await seal(key, entry, file.bytes))
      media.push({ entry, owner_type: m.ownerType, owner_id: m.ownerId, name: file.name, mime: file.mime, private: file.private })
    } catch (e) {
      console.warn('[backup] attachment export failed', m.att.id, e)
      summary.mediaFailed++
    }
  }
  summary.media = media.length

  onProgress({ phase: 'finish' })
  const data = { format: FORMAT, version: VERSION, exported_at: new Date().toISOString(), origin, records, media }
  zip.add(DATA_ENTRY, await seal(key, DATA_ENTRY, new TextEncoder().encode(JSON.stringify(data))))
  return { blob: zip.toBlob(), summary }
}
