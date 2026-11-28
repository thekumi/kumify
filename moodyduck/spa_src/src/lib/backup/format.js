export const FORMAT = 'moodyduck-backup'
export const VERSION = 1
export const MANIFEST_ENTRY = 'moodyduck-backup.json'
export const DATA_ENTRY = 'data.bin'

// A record's identity survives export and import: records created here are
// identified by where they live, imported ones keep the identity they were
// imported under (stored as _import_ref inside the encrypted payload). This
// is what lets an import skip records that already exist, including when a
// backup is restored into the account it came from.
export function naturalIdentity(origin, userId, type, id) {
  return `${origin}|${userId}|${type}|${id}`
}

// Decrypts an encrypted_payload. Returns { ok: true, secret } (secret is null
// when there was no payload) or { ok: false } when it could not be decrypted.
export async function decryptSecret(ks, encryptedPayload) {
  if (!encryptedPayload) return { ok: true, secret: null }
  const input = { encrypted_payload: encryptedPayload }
  const out = await ks.decrypt(input)
  // ks.decrypt hands back its input unchanged when decryption fails.
  if (out === input) return { ok: false }
  const { encrypted_payload: _ep, ...secret } = out
  return { ok: true, secret }
}

export function identityOf(secret, origin, userId, type, id) {
  return secret?._import_ref ?? naturalIdentity(origin, userId, type, id)
}

export function pathWithoutQuery(path) {
  return path.split('?')[0]
}

export async function runPool(items, size, fn) {
  let next = 0
  async function worker() {
    while (next < items.length) {
      const i = next++
      await fn(items[i], i)
    }
  }
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, worker))
}
