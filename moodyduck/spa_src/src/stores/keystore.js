import { defineStore } from 'pinia'
import { ref } from 'vue'
import { getDeviceRecord, putDeviceRecord, clearDeviceRecord } from '@/keystore/db'
import { generateDeviceKeyPair, exportPublicKey, importPublicKey, computeDeviceFingerprint } from '@/keystore/device'
import { generateDataKey, wrapDataKey, unwrapDataKey } from '@/keystore/datakey'
import { unwrapDataKeyFromBackup } from '@/keystore/backup'
import { decryptPayload, encryptPayload } from '@/keystore/fields'
import {
  generateUserKeyPair,
  exportUserPublicKey,
  wrapUserPrivateKey,
  unwrapUserPrivateKey,
} from '@/keystore/userkey'
import { apiFetch } from '@/keystore/util'
import { isNetworkError } from '@/api/client'
import { runScrub } from '@/keystore/scrub'
import { wrapDataKeyForLock, unwrapDataKeyFromLock } from '@/keystore/lock'

const AUTOLOCK_KEY = 'ks:autolock-minutes'

export const useKeystoreStore = defineStore('keystore', () => {
  const dataKey = ref(null)
  const userPrivateKey = ref(null)
  const myDeviceId = ref(null)
  const myFingerprint = ref(null)
  // idle | booting | needs_passphrase | waiting | ready | failed | locked
  const status = ref('idle')
  // Set when status === 'needs_passphrase'; holds { encrypted_data_key, kdf_salt }
  const backupPayload = ref(null)
  // True when status === 'needs_passphrase' but other devices also hold the key
  const canCrossVerify = ref(false)
  // True when a PIN-wrapped key is stored in IndexedDB
  const lockConfigured = ref(false)

  let _passphraseResolve = null
  let _passphraseReject = null
  let _pendingRecord = null
  let _autoLockTimer = null
  let _autoLockListening = false

  async function _registerDevice() {
    const keyPair = await generateDeviceKeyPair()
    const publicKeyB64 = await exportPublicKey(keyPair.publicKey)
    let label
    try {
      label = window.Android?.getDeviceInfo
        ? JSON.parse(window.Android.getDeviceInfo()).model
        : null
    } catch { label = null }
    label = (label || navigator.userAgent).substring(0, 255)
    const res = await apiFetch('POST', '/api/devices/', { public_key: publicKeyB64, label })
    if (!res.ok) throw new Error('Device registration failed')
    const device = await res.json()
    const record = {
      device_id: device.device_id,
      private_key: keyPair.privateKey,
      public_key_b64: publicKeyB64,
      data_key: null,
    }
    await putDeviceRecord(record)
    return record
  }

  async function _wrapAndRegister(record, key) {
    const myPublicKey = await importPublicKey(record.public_key_b64)
    const wrapped = await wrapDataKey(key, myPublicKey)
    await apiFetch('PATCH', `/api/devices/${record.device_id}/key/`, { encrypted_data_key: wrapped })
  }

  function _startWaitingPoll(record) {
    status.value = 'waiting'
    ;(async function pollForKey() {
      await new Promise(r => setTimeout(r, 5000))
      if (status.value !== 'waiting') return
      try {
        const r = await apiFetch('GET', `/api/devices/${record.device_id}/`)
        if (r.ok) {
          const { encrypted_data_key } = await r.json()
          if (encrypted_data_key) {
            status.value = 'idle'
            boot()
            return
          }
        }
      } catch {}
      pollForKey()
    })()
  }

  async function _obtainDataKey(record, deviceState) {
    if (deviceState.encrypted_data_key) {
      const key = await unwrapDataKey(deviceState.encrypted_data_key, record.private_key)
      await _wrapAndRegister(record, key)
      return key
    }

    // Fetch both in parallel so we can offer a choice when both are available.
    const [backupRes, devicesRes] = await Promise.all([
      apiFetch('GET', '/api/keybackup/'),
      apiFetch('GET', '/api/devices/'),
    ])

    let backup = null
    if (backupRes.ok) backup = await backupRes.json()

    let othersWithKey = []
    if (devicesRes.ok) {
      const { results: devices } = await devicesRes.json()
      othersWithKey = devices.filter(
        (d) => d.device_id !== record.device_id && d.has_data_key
      )
    }

    if (backup) {
      backupPayload.value = backup
      canCrossVerify.value = othersWithKey.length > 0
      _pendingRecord = record
      status.value = 'needs_passphrase'
      // Suspend until submitPassphrase() or switchToWaiting() is called by the UI.
      return new Promise((resolve, reject) => {
        _passphraseResolve = async (passphrase) => {
          const key = await unwrapDataKeyFromBackup(
            backup.encrypted_data_key,
            backup.kdf_salt,
            passphrase
          )
          await _wrapAndRegister(record, key)
          resolve(key)
        }
        _passphraseReject = reject
      })
    }

    if (othersWithKey.length > 0) {
      _startWaitingPoll(record)
      return null
    }

    const key = await generateDataKey()
    await _wrapAndRegister(record, key)
    return key
  }

  // Switch from the passphrase modal to cross-device verification.
  function switchToWaiting() {
    if (!_pendingRecord) return
    const record = _pendingRecord
    _pendingRecord = null
    canCrossVerify.value = false
    // _startWaitingPoll sets status = 'waiting' synchronously, so boot()'s
    // catch sees 'waiting' and does not set status to 'failed'.
    _startWaitingPoll(record)
    if (_passphraseReject) {
      _passphraseReject(new Error('cancelled'))
      _passphraseResolve = null
      _passphraseReject = null
    }
  }

  // Switch from the waiting banner back to the passphrase modal.
  function switchToPassphrase() {
    // Setting status to idle stops the poll (it guards on status === 'waiting')
    // and allows boot() to re-run, which will fetch the backup and re-enter
    // the needs_passphrase state.
    status.value = 'idle'
    boot()
  }

  function _triggerStaging(key) {
    if (!key || sessionStorage.getItem('ks:staged')) return
    sessionStorage.setItem('ks:staged', '1')
    runScrub(key)
      .then(({ staged, scrubbed }) => {
        if (staged > 0) console.info(`[staging] Encrypted ${staged} record(s)`)
        if (scrubbed > 0) console.info(`[scrub] Merged plaintext into ${scrubbed} record(s)`)
      })
      .catch(e => console.warn('[staging] failed:', e))
  }

  async function boot() {
    if (status.value !== 'idle') return
    status.value = 'booting'
    try {
      let record = await getDeviceRecord()
      if (!record) record = await _registerDevice()
      myDeviceId.value = record.device_id
      if (!myFingerprint.value && record.public_key_b64) {
        computeDeviceFingerprint(record.public_key_b64)
          .then(f => { myFingerprint.value = f })
          .catch(() => {})
      }

      // If a PIN-wrapped key exists, don't proceed — require PIN to unlock.
      if (record.lock_wrapped) {
        lockConfigured.value = true
        status.value = 'locked'
        return
      }

      let key
      const cachedKey = !!record.data_key
      if (cachedKey) {
        // Trust the cached key and finish booting without the network, so the
        // app works offline even when requests hang instead of failing fast.
        // The server-side checks run afterwards in _checkWithServer().
        key = record.data_key
      } else {
        const deviceRes = await apiFetch('GET', `/api/devices/${record.device_id}/`)
        if (deviceRes.ok) {
          const deviceState = await deviceRes.json()
          key = await _obtainDataKey(record, deviceState)
        } else if (deviceRes.status !== 404) {
          // Expired token or server trouble: says nothing about the device.
          throw new Error(`Device lookup failed with status ${deviceRes.status}`)
        } else {
          // Stale IndexedDB entry — clear it and start fresh
          await clearDeviceRecord()
          record = await _registerDevice()
          myDeviceId.value = record.device_id
          key = await _obtainDataKey(record, { encrypted_data_key: null })
        }
        if (key) {
          record = { ...record, data_key: key }
          await putDeviceRecord(record)
        }
      }

      // Migrate old keys that lack wrapKey/unwrapKey usages
      if (key && !key.usages.includes('wrapKey')) {
        try {
          const raw = await crypto.subtle.exportKey('raw', key)
          key = await crypto.subtle.importKey(
            'raw',
            raw,
            { name: 'AES-GCM', length: 256 },
            true,
            ['encrypt', 'decrypt', 'wrapKey', 'unwrapKey']
          )
          record = { ...record, data_key: key }
          await putDeviceRecord(record)
        } catch (e) {
          console.warn('[keystore] Could not migrate data key usages:', e)
        }
      }

      dataKey.value = key
      _triggerStaging(key)

      if (key && record.user_private_key) userPrivateKey.value = record.user_private_key

      if (status.value === 'booting') {
        _setupAutoLock()
        status.value = 'ready'
      }

      if (key) {
        _checkWithServer(record, key, { verifyDevice: cachedKey })
          .catch(e => {
            if (!isNetworkError(e)) console.warn('[keystore] Background check failed:', e)
          })
      }
    } catch (e) {
      console.error('[keystore] Boot failed:', e)
      if (status.value === 'booting') status.value = 'failed'
    }
  }

  // Runs after boot without blocking it. When the key came from IndexedDB,
  // confirms the device still exists on the server and re-registers it if not
  // (server reset, different install). Then fetches or creates the user key
  // pair if this device has none cached. A network failure just leaves things
  // as they are until the next boot.
  async function _checkWithServer(record, key, { verifyDevice }) {
    if (verifyDevice) {
      const check = await apiFetch('GET', `/api/devices/${record.device_id}/`)
      if (check.status === 404) {
        // Start from the stored record rather than the boot-time copy, so a
        // lock PIN set in the meantime survives the re-registration.
        const current = await getDeviceRecord()
        const fresh = await _registerDevice()
        await _wrapAndRegister(fresh, key)
        record = {
          ...current,
          device_id: fresh.device_id,
          private_key: fresh.private_key,
          public_key_b64: fresh.public_key_b64,
        }
        await putDeviceRecord(record)
        myDeviceId.value = record.device_id
      }
    }

    if (record.user_private_key) return
    let userKey
    const res = await apiFetch('GET', '/api/userkeypair/')
    if (res.ok) {
      const { encrypted_private_key } = await res.json()
      userKey = await unwrapUserPrivateKey(encrypted_private_key, key)
    } else if (res.status === 404) {
      const kp = await generateUserKeyPair()
      const pubB64 = await exportUserPublicKey(kp.publicKey)
      const encPriv = await wrapUserPrivateKey(kp.privateKey, key)
      const createRes = await apiFetch('POST', '/api/userkeypair/', {
        public_key: pubB64,
        encrypted_private_key: encPriv,
      })
      if (createRes.ok) userKey = await unwrapUserPrivateKey(encPriv, key)
    }
    if (!userKey) return
    // Re-read the record: a lock PIN may have been set while this ran.
    const current = await getDeviceRecord()
    if (current?.device_id === record.device_id) {
      await putDeviceRecord({ ...current, user_private_key: userKey })
    }
    if (dataKey.value === key) userPrivateKey.value = userKey
  }

  // Called by the passphrase modal when the user submits a passphrase.
  // Throws on wrong passphrase so the modal can show the error.
  async function submitPassphrase(passphrase) {
    if (!_passphraseResolve) throw new Error('No passphrase prompt pending')
    await _passphraseResolve(passphrase)
    _setupAutoLock()
    canCrossVerify.value = false
    _pendingRecord = null
    status.value = 'ready'
    _passphraseResolve = null
    _passphraseReject = null
  }

  async function decrypt(item) {
    if (!item?.encrypted_payload || !dataKey.value) return item
    try {
      const plain = await decryptPayload(dataKey.value, item.encrypted_payload)
      return { ...item, ...plain }
    } catch (e) {
      console.warn('[keystore] decryptPayload failed for item', item.id, e)
      return item
    }
  }

  async function decryptAll(items) {
    if (!items?.length) return items
    return Promise.all(items.map(decrypt))
  }

  function lock() {
    clearTimeout(_autoLockTimer)
    _autoLockTimer = null
    dataKey.value = null
    userPrivateKey.value = null
    status.value = 'locked'
  }

  // If a lock PIN is configured, unwrap the key from the PIN.
  // If no PIN is configured, re-runs boot() which reads the raw key from IndexedDB.
  // Throws on wrong PIN so the UI can show an error.
  async function unlock(pin) {
    const record = await getDeviceRecord()
    if (record?.lock_wrapped) {
      const key = await unwrapDataKeyFromLock(record.lock_wrapped, record.lock_salt, pin)
      dataKey.value = key
      if (record.user_private_key) userPrivateKey.value = record.user_private_key
      _setupAutoLock()
      status.value = 'ready'
      _triggerStaging(key)
    } else {
      status.value = 'idle'
      await boot()
    }
  }

  // Wrap the current data key with a PIN and store it in IndexedDB.
  // After this, the raw key is never written to IndexedDB again.
  async function setLockPin(pin) {
    if (!dataKey.value) throw new Error('No data key available')
    const { lock_salt, lock_wrapped } = await wrapDataKeyForLock(dataKey.value, pin)
    const record = await getDeviceRecord()
    await putDeviceRecord({ ...record, data_key: null, lock_salt, lock_wrapped })
    lockConfigured.value = true
  }

  // Verify a PIN without changing any state. Returns true if correct (or if no
  // lock is configured), false if the PIN is wrong.
  async function verifyPin(pin) {
    const record = await getDeviceRecord()
    if (!record?.lock_wrapped) return true
    try {
      await unwrapDataKeyFromLock(record.lock_wrapped, record.lock_salt, pin)
      return true
    } catch {
      return false
    }
  }

  // Verify the current PIN, then restore raw key storage and clear the lock.
  // Throws on wrong PIN.
  async function removeLockPin(pin) {
    const record = await getDeviceRecord()
    if (!record?.lock_wrapped) return
    const key = await unwrapDataKeyFromLock(record.lock_wrapped, record.lock_salt, pin)
    await putDeviceRecord({ ...record, data_key: key, lock_salt: null, lock_wrapped: null })
    lockConfigured.value = false
  }

  // Change PIN: verify old PIN, then re-wrap with new PIN.
  // Throws on wrong old PIN.
  async function changeLockPin(oldPin, newPin) {
    const record = await getDeviceRecord()
    if (!record?.lock_wrapped) throw new Error('No lock PIN configured')
    const key = await unwrapDataKeyFromLock(record.lock_wrapped, record.lock_salt, oldPin)
    const { lock_salt, lock_wrapped } = await wrapDataKeyForLock(key, newPin)
    await putDeviceRecord({ ...record, lock_salt, lock_wrapped })
  }

  function _setupAutoLock() {
    if (_autoLockListening) return
    _autoLockListening = true
    document.addEventListener('visibilitychange', () => {
      if (!dataKey.value) return
      if (document.hidden) {
        const raw = localStorage.getItem(AUTOLOCK_KEY) ?? '5'
        if (raw === 'never') return
        const ms = Number(raw) * 60 * 1000
        if (ms === 0) { lock(); return }
        _autoLockTimer = setTimeout(lock, ms)
      } else {
        clearTimeout(_autoLockTimer)
        _autoLockTimer = null
      }
    })
  }

  async function grantKey(device) {
    if (!dataKey.value) throw new Error('No data key available')
    const recipientKey = await importPublicKey(device.public_key)
    const wrapped = await wrapDataKey(dataKey.value, recipientKey)
    const res = await apiFetch('PATCH', `/api/devices/${device.device_id}/key/`, {
      encrypted_data_key: wrapped,
    })
    if (!res.ok) throw new Error('Failed to grant key')
  }

  return {
    dataKey,
    userPrivateKey,
    myDeviceId,
    myFingerprint,
    status,
    backupPayload,
    canCrossVerify,
    lockConfigured,
    boot,
    submitPassphrase,
    switchToWaiting,
    switchToPassphrase,
    lock,
    unlock,
    verifyPin,
    setLockPin,
    removeLockPin,
    changeLockPin,
    decrypt,
    decryptAll,
    grantKey,
    encryptPayload: (fields) => encryptPayload(dataKey.value, fields),
  }
})
