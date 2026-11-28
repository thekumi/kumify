import { defineStore } from 'pinia'
import { ref } from 'vue'
import { sync as runSync, getLastSync, onSyncComplete, offSyncComplete } from '@/lib/sync'

// Automatic triggers (resume, reconnect, unlock, timer) are throttled to one
// per MIN_AUTO_INTERVAL_MS; explicit triggers always run.
const MIN_AUTO_INTERVAL_MS = 30 * 1000
const PERIODIC_MS = 5 * 60 * 1000

export const useSyncStore = defineStore('sync', () => {
  const syncing = ref(false)
  const lastSync = ref(null)
  const revision = ref(0)

  let lastStarted = 0
  let canSync = () => true
  let timer = null

  async function init({ isReady } = {}) {
    if (isReady) canSync = isReady
    lastSync.value = await getLastSync()
    onSyncComplete(_onComplete)
    document.addEventListener('visibilitychange', _onVisibility)
    window.addEventListener('online', triggerAuto)
    timer = setInterval(() => {
      if (document.visibilityState === 'visible') triggerAuto()
    }, PERIODIC_MS)
  }

  function _onVisibility() {
    if (document.visibilityState === 'visible') triggerAuto()
  }

  function _onComplete() {
    getLastSync().then(ts => { lastSync.value = ts })
    revision.value++
  }

  async function trigger(opts) {
    lastStarted = Date.now()
    syncing.value = true
    try {
      await runSync(opts)
    } finally {
      syncing.value = false
    }
  }

  function triggerAuto() {
    if (!navigator.onLine || !canSync()) return
    if (Date.now() - lastStarted < MIN_AUTO_INTERVAL_MS) return
    trigger()
  }

  function dispose() {
    offSyncComplete(_onComplete)
    document.removeEventListener('visibilitychange', _onVisibility)
    window.removeEventListener('online', triggerAuto)
    clearInterval(timer)
  }

  return { syncing, lastSync, revision, init, trigger, triggerAuto, dispose }
})
