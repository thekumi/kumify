import { b64decode, b64encode } from '@/keystore/util'

// Password-based encryption for backup archives. Each zip entry is sealed
// separately as iv || AES-GCM(ciphertext), with the entry name as additional
// authenticated data so entries cannot be swapped between positions.

export const KDF_ITERATIONS = 600_000

export function newKdfParams() {
  return {
    name: 'PBKDF2',
    hash: 'SHA-256',
    iterations: KDF_ITERATIONS,
    salt: b64encode(crypto.getRandomValues(new Uint8Array(16))),
  }
}

export async function deriveBackupKey(password, kdf) {
  if (kdf?.name !== 'PBKDF2' || kdf.hash !== 'SHA-256') throw new Error('Unsupported backup key derivation')
  const material = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey'],
  )
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: b64decode(kdf.salt), iterations: kdf.iterations, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

export async function seal(key, name, bytes) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(name) }, key, bytes,
  )
  const out = new Uint8Array(12 + ct.byteLength)
  out.set(iv, 0)
  out.set(new Uint8Array(ct), 12)
  return out
}

// Throws on a wrong password or tampered entry.
export async function open(key, name, sealed) {
  return new Uint8Array(await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: sealed.slice(0, 12), additionalData: new TextEncoder().encode(name) },
    key,
    sealed.slice(12),
  ))
}
