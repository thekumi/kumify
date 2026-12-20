// Letters to your future self. Everything, including the year a letter is
// meant for, lives in the encrypted payload: { for_year, text, written_at }.

import { dbGetAll } from '@/lib/db'
import { createOrQueue, deleteOrQueue, saveEncryptedOrQueue } from '@/lib/offlineMutation'

const FIELDS = ['for_year', 'text', 'written_at']

/** Decrypted letters, oldest first. */
export async function loadLetters(ks) {
  const raw = await dbGetAll('letters')
  const dec = await ks.decryptAll(raw)
  return dec
    .map((l, i) => ({ ...l, for_year: Number(l.for_year), _raw: raw[i] }))
    .filter(l => l.text)
    .sort((a, b) => String(a.written_at).localeCompare(String(b.written_at)))
}

/** Create or update the letter for `forYear`. */
export async function saveLetter(ks, { existing, forYear, text }) {
  const payload = { for_year: forYear, text, written_at: new Date().toISOString() }
  if (existing?.id) {
    return saveEncryptedOrQueue('/letters/', existing.id, payload, FIELDS, existing._raw, ks, 'letters')
  }
  return createOrQueue('/letters/', { encrypted_payload: await ks.encryptPayload(payload) }, 'letters')
}

export function deleteLetter(letter) {
  return deleteOrQueue('/letters/', letter.id, 'letters')
}
