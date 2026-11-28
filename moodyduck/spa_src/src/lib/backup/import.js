import { api } from '@/api/client'
import { uploadAttachment } from '@/api/mood'
import { uploadDreamAttachment } from '@/api/dreams'
import { openZip } from '@/lib/zip'
import { deriveBackupKey, open } from './crypto'
import {
  DATA_ENTRY, FORMAT, MANIFEST_ENTRY, VERSION,
  decryptSecret, identityOf, pathWithoutQuery, runPool,
} from './format'
import { TYPES, defaultBuild } from './types'

export class BackupError extends Error {}

// Opens and decrypts a backup file. Throws BackupError with a user-facing
// message for files that are not backups, are too new, or a wrong password.
export async function readBackup(file, password) {
  let zip
  try {
    zip = await openZip(file)
  } catch {
    throw new BackupError('This is not a MoodyDuck backup file.')
  }
  if (!zip.has(MANIFEST_ENTRY) || !zip.has(DATA_ENTRY)) throw new BackupError('This is not a MoodyDuck backup file.')
  const manifest = JSON.parse(new TextDecoder().decode(await zip.read(MANIFEST_ENTRY)))
  if (manifest.format !== FORMAT) throw new BackupError('This is not a MoodyDuck backup file.')
  if (manifest.version > VERSION) throw new BackupError('This backup was made by a newer version of MoodyDuck. Update the app and try again.')

  const key = await deriveBackupKey(password, manifest.kdf)
  let data
  try {
    data = JSON.parse(new TextDecoder().decode(await open(key, DATA_ENTRY, await zip.read(DATA_ENTRY))))
  } catch {
    throw new BackupError('Wrong password, or the file is damaged.')
  }
  return { zip, key, data, manifest }
}

const CONCURRENCY = 4

// Merges a decrypted backup into the current account, skipping records that
// already exist. Returns per-type { created, skipped, failed } plus media counts.
export async function importBackup({ ks, backup, userId, onProgress = () => {} }) {
  const { zip, key, data } = backup
  const origin = window.location.origin
  const idMap = {}
  const createdIds = {}
  const ref = (type, oldId) => (oldId == null ? undefined : idMap[type]?.get(String(oldId)))
  const encrypt = obj => ks.encryptPayload(obj)
  const summary = { types: {}, media: { uploaded: 0, skipped: 0, failed: 0 } }

  for (const [i, t] of TYPES.entries()) {
    const recs = data.records?.[t.type] ?? []
    const map = new Map()
    idMap[t.type] = map
    createdIds[t.type] = new Set()
    const counts = { created: 0, skipped: 0, failed: 0 }
    summary.types[t.type] = counts
    onProgress({ phase: 'records', type: t.type, step: i + 1, steps: TYPES.length, done: 0, total: recs.length })
    if (!recs.length) continue

    // Index what this account already has.
    const existing = new Map()
    const byVirtualKey = new Map()
    const bySource = new Map()
    for (const e of await api.getAll(t.path)) {
      if (t.virtual && e.virtual_key) byVirtualKey.set(e.virtual_key, e.id)
      if (e.source) bySource.set(e.source, e.id)
      if (t.plaintextOnly) {
        existing.set(`${t.matchBy}:${e[t.matchBy]}`, e.id)
      } else {
        const d = await decryptSecret(ks, e.encrypted_payload)
        existing.set(identityOf(d.ok ? d.secret : null, origin, userId, t.type, e.id), e.id)
      }
    }

    let done = 0
    await runPool(recs, CONCURRENCY, async rec => {
      try {
        const oldId = String(rec.id)
        if (t.virtual && rec.plain.virtual_key) {
          const id = byVirtualKey.get(rec.plain.virtual_key)
          if (id !== undefined) { map.set(oldId, id); counts.skipped++ } else counts.failed++
          return
        }
        const identity = t.plaintextOnly ? `${t.matchBy}:${rec.plain[t.matchBy]}` : rec.identity
        const match = existing.get(identity) ?? (rec.plain.source ? bySource.get(rec.plain.source) : undefined)
        if (match !== undefined) { map.set(oldId, match); counts.skipped++; return }

        const built = await (t.build ?? defaultBuild)(rec, ref, encrypt)
        if (t.requires && Object.keys(t.requires).some(k => built.plain[k] === undefined)) { counts.failed++; return }
        const body = { ...built.plain }
        if (!t.plaintextOnly) {
          const secret = 'secret' in built ? built.secret : rec.secret
          body.encrypted_payload = await encrypt({ ...(secret ?? {}), _import_ref: identity })
        }
        const created = await api.post(t.createPath ?? pathWithoutQuery(t.path), body)
        map.set(oldId, created.id)
        createdIds[t.type].add(oldId)
        counts.created++
      } catch (e) {
        console.warn(`[backup] import of ${t.type} #${rec.id} failed`, e)
        counts.failed++
      } finally {
        onProgress({ phase: 'records', type: t.type, step: i + 1, steps: TYPES.length, done: ++done, total: recs.length })
      }
    })
  }

  // Attachments only go onto records created by this import; records that
  // already existed are assumed to have theirs.
  const uploads = { status: uploadAttachment, dream: (id, file, k, priv, _src, opts) => uploadDreamAttachment(id, file, k, priv, opts) }
  const media = data.media ?? []
  let done = 0
  await runPool(media, 2, async m => {
    try {
      const t = TYPES.find(x => x.type === m.owner_type)
      if (!t?.media || !createdIds[m.owner_type]?.has(String(m.owner_id))) { summary.media.skipped++; return }
      const bytes = await open(key, m.entry, await zip.read(m.entry))
      const file = new File([bytes], m.name || 'attachment', { type: m.mime || 'application/octet-stream' })
      await uploads[t.media.upload](ref(m.owner_type, m.owner_id), file, ks.dataKey, !!m.private, null, { reduce: false })
      summary.media.uploaded++
    } catch (e) {
      console.warn('[backup] attachment import failed', m.entry, e)
      summary.media.failed++
    } finally {
      onProgress({ phase: 'media', done: ++done, total: media.length })
    }
  })

  return summary
}
