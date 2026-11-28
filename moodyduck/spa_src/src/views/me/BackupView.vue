<template>
    <div class="pb-nav">
        <TopBar title="Export & Import" :back="true" />
        <div class="px-4 py-4 space-y-3">
            <p v-if="!ks.dataKey"
               class="text-sm text-amber-700 bg-amber-50 rounded-xl px-4 py-3">
                Unlock the app to export or import data.
            </p>
            <!-- Export -->
            <section class="bg-white rounded-2xl border border-stone-100 shadow-sm p-4 space-y-3">
                <div class="flex items-center gap-2">
                    <i class="ph ph-export text-lg text-sky-600"></i>
                    <h2 class="text-sm font-semibold text-stone-700">Export</h2>
                </div>
                <p class="text-xs text-stone-400 leading-relaxed">
                    Saves all your entries, settings and attachments into one file, encrypted with a password you choose.
                    The file can be imported into this or another MoodyDuck server.
                </p>
                <template v-if="!exportBusy && !exportResult">
                    <input v-model="exportPassword"
                           type="password"
                           autocomplete="new-password"
                           placeholder="Backup password (at least 8 characters)"
                           class="w-full px-3 py-2.5 rounded-xl border border-stone-200 focus:outline-none focus:ring-2 focus:ring-sky-400 text-stone-800 bg-stone-50 text-sm" />
                    <input v-model="exportConfirm"
                           type="password"
                           autocomplete="new-password"
                           placeholder="Repeat password"
                           @keydown.enter="startExport"
                           class="w-full px-3 py-2.5 rounded-xl border border-stone-200 focus:outline-none focus:ring-2 focus:ring-sky-400 text-stone-800 bg-stone-50 text-sm" />
                    <p class="text-xs text-amber-700 bg-amber-50 rounded-xl px-3 py-2">
                        There is no way to recover a forgotten backup password.
                    </p>
                    <p v-if="exportError"
                       class="text-sm text-red-600 bg-red-50 rounded-xl px-3 py-2">{{ exportError }}</p>
                    <button type="button"
                            @click="startExport"
                            :disabled="!canExport || anyBusy"
                            class="w-full py-3 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white font-semibold rounded-xl transition-colors text-sm">
                        Create backup
                    </button>
                </template>
                <div v-else-if="exportBusy" class="space-y-2">
                    <p class="text-sm text-stone-600">{{ exportStatus }}</p>
                    <ProgressBar :value="exportFraction" color="bg-sky-500" />
                    <p class="text-xs text-stone-400">Keep the app open until this finishes.</p>
                </div>
                <div v-else class="space-y-2">
                    <p class="text-sm text-green-700 bg-green-50 rounded-xl px-3 py-2">
                        Backup created: {{ exportResult.total }} records and {{ exportResult.summary.media }} attachments,
                        {{ formatBytes(exportResult.blob.size) }}.
                    </p>
                    <p v-if="exportResult.summary.undecryptable || exportResult.summary.mediaFailed"
                       class="text-xs text-amber-700 bg-amber-50 rounded-xl px-3 py-2">
                        <span v-if="exportResult.summary.undecryptable">{{ exportResult.summary.undecryptable }} records could not be decrypted with this device's key and were left out. </span>
                        <span v-if="exportResult.summary.mediaFailed">{{ exportResult.summary.mediaFailed }} attachments could not be downloaded and were left out.</span>
                    </p>
                    <div class="flex gap-2">
                        <button type="button"
                                @click="saveExport"
                                class="flex-1 py-2.5 rounded-xl border border-sky-200 bg-sky-50 text-sky-700 text-sm font-medium hover:bg-sky-100 transition-colors">
                            Save again
                        </button>
                        <button type="button"
                                @click="resetExport"
                                class="flex-1 py-2.5 rounded-xl border border-stone-200 text-stone-600 text-sm font-medium hover:bg-stone-50 transition-colors">
                            Done
                        </button>
                    </div>
                </div>
            </section>
            <!-- Import -->
            <section class="bg-white rounded-2xl border border-stone-100 shadow-sm p-4 space-y-3">
                <div class="flex items-center gap-2">
                    <i class="ph ph-download-simple text-lg text-sky-600"></i>
                    <h2 class="text-sm font-semibold text-stone-700">Import</h2>
                </div>
                <p class="text-xs text-stone-400 leading-relaxed">
                    Adds the contents of a backup to this account. Anything already here is kept, and records the
                    account already has are skipped, so importing the same file twice is safe.
                </p>
                <template v-if="!backup && !importBusy && !importResult">
                    <label class="flex items-center gap-3 px-3 py-2.5 rounded-xl border border-dashed border-stone-300 cursor-pointer hover:bg-stone-50">
                        <i class="ph ph-file-zip text-xl text-stone-400"></i>
                        <span class="text-sm truncate"
                              :class="importFile ? 'text-stone-700' : 'text-stone-400'">
                            {{ importFile ? importFile.name : 'Choose backup file…' }}
                        </span>
                        <input type="file"
                               accept=".zip,application/zip"
                               class="hidden"
                               @change="onPickFile" />
                    </label>
                    <input v-model="importPassword"
                           type="password"
                           autocomplete="off"
                           placeholder="Backup password"
                           @keydown.enter="openImport"
                           class="w-full px-3 py-2.5 rounded-xl border border-stone-200 focus:outline-none focus:ring-2 focus:ring-sky-400 text-stone-800 bg-stone-50 text-sm" />
                    <p v-if="importError"
                       class="text-sm text-red-600 bg-red-50 rounded-xl px-3 py-2">{{ importError }}</p>
                    <button type="button"
                            @click="openImport"
                            :disabled="!importFile || !importPassword || opening || anyBusy"
                            class="w-full py-3 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white font-semibold rounded-xl transition-colors text-sm">
                        {{ opening ? 'Opening…' : 'Open backup' }}
                    </button>
                </template>
                <!-- Preview -->
                <div v-else-if="backup && !importBusy && !importResult" class="space-y-3">
                    <p class="text-xs text-stone-500">Exported {{ formatDate(backup.data.exported_at) }} from {{ backup.data.origin }}</p>
                    <ul class="text-sm divide-y divide-stone-50 border border-stone-100 rounded-xl">
                        <li v-for="row in previewRows"
                            :key="row.type"
                            class="flex justify-between px-3 py-1.5">
                            <span class="text-stone-600">{{ row.label }}</span>
                            <span class="text-stone-400 tabular-nums">{{ row.count }}</span>
                        </li>
                        <li class="flex justify-between px-3 py-1.5">
                            <span class="text-stone-600">Attachments</span>
                            <span class="text-stone-400 tabular-nums">{{ backup.data.media?.length ?? 0 }}</span>
                        </li>
                    </ul>
                    <div class="flex gap-2">
                        <button type="button"
                                @click="resetImport"
                                class="flex-1 py-2.5 rounded-xl border border-stone-200 text-stone-600 text-sm font-medium hover:bg-stone-50 transition-colors">
                            Cancel
                        </button>
                        <button type="button"
                                @click="startImport"
                                :disabled="anyBusy"
                                class="flex-1 py-2.5 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white font-semibold rounded-xl transition-colors text-sm">
                            Import
                        </button>
                    </div>
                </div>
                <div v-else-if="importBusy" class="space-y-2">
                    <p class="text-sm text-stone-600">{{ importStatus }}</p>
                    <ProgressBar :value="importFraction" color="bg-sky-500" />
                    <p class="text-xs text-stone-400">Keep the app open until this finishes.</p>
                </div>
                <!-- Result -->
                <div v-else class="space-y-3">
                    <p class="text-sm rounded-xl px-3 py-2"
                       :class="importTotals.failed ? 'text-amber-700 bg-amber-50' : 'text-green-700 bg-green-50'">
                        Imported {{ importTotals.created }} records and {{ importResult.media.uploaded }} attachments.
                        {{ importTotals.skipped }} records were already here.
                        <template v-if="importTotals.failed || importResult.media.failed">
                            {{ importTotals.failed + importResult.media.failed }} items could not be imported.
                        </template>
                    </p>
                    <ul class="text-xs divide-y divide-stone-50 border border-stone-100 rounded-xl">
                        <li class="grid grid-cols-4 px-3 py-1.5 font-semibold text-stone-400">
                            <span class="col-span-1"></span>
                            <span class="text-right">New</span>
                            <span class="text-right">Skipped</span>
                            <span class="text-right">Failed</span>
                        </li>
                        <li v-for="row in resultRows"
                            :key="row.type"
                            class="grid grid-cols-4 px-3 py-1.5 tabular-nums">
                            <span class="text-stone-600 truncate">{{ row.label }}</span>
                            <span class="text-right text-stone-600">{{ row.created }}</span>
                            <span class="text-right text-stone-400">{{ row.skipped }}</span>
                            <span class="text-right"
                                  :class="row.failed ? 'text-red-600' : 'text-stone-300'">{{ row.failed }}</span>
                        </li>
                    </ul>
                    <button type="button"
                            @click="resetImport"
                            class="w-full py-2.5 rounded-xl border border-stone-200 text-stone-600 text-sm font-medium hover:bg-stone-50 transition-colors">
                        Done
                    </button>
                </div>
            </section>
        </div>
        <BottomNav />
    </div>
</template>
<script setup>
import { computed, h, onUnmounted, ref } from 'vue'
import TopBar from '@/components/TopBar.vue'
import BottomNav from '@/components/BottomNav.vue'
import { useAuthStore } from '@/stores/auth'
import { useKeystoreStore } from '@/stores/keystore'
import { useSyncStore } from '@/stores/sync'
import { exportBackup } from '@/lib/backup/export'
import { BackupError, importBackup, readBackup } from '@/lib/backup/import'
import { TYPES, TYPE_LABELS } from '@/lib/backup/types'

const ProgressBar = (props) => h('div', { class: 'w-full bg-stone-100 rounded-full h-2 overflow-hidden' }, [
  h('div', { class: `h-2 rounded-full transition-all ${props.color}`, style: `width:${Math.round((props.value ?? 0) * 100)}%` }),
])
ProgressBar.props = ['value', 'color']

const auth = useAuthStore()
const ks = useKeystoreStore()
const syncStore = useSyncStore()

const MIN_PASSWORD = 8

function formatBytes(n) {
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`
  return `${(n / (1024 * 1024)).toFixed(1)} MB`
}

function formatDate(iso) {
  return iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'unknown date'
}

// Long exports and imports should not be cut short by the screen sleeping.
let wakeLock = null
async function holdWakeLock() {
  try { wakeLock = await navigator.wakeLock?.request('screen') } catch { wakeLock = null }
}
function releaseWakeLock() {
  wakeLock?.release?.().catch(() => {})
  wakeLock = null
}

// Export

const exportPassword = ref('')
const exportConfirm = ref('')
const exportBusy = ref(false)
const exportStatus = ref('')
const exportFraction = ref(0)
const exportError = ref('')
const exportResult = ref(null)
let exportUrl = null

const canExport = computed(() =>
  !!ks.dataKey && exportPassword.value.length >= MIN_PASSWORD && exportPassword.value === exportConfirm.value
)

function filename() {
  return `moodyduck-backup-${new Date().toISOString().slice(0, 10)}.zip`
}

function saveExport() {
  if (!exportResult.value) return
  // The object URL stays valid while this page is open: the Android app
  // streams it to Downloads in chunks, which can outlast a short timeout.
  if (!exportUrl) exportUrl = URL.createObjectURL(exportResult.value.blob)
  const a = document.createElement('a')
  a.href = exportUrl
  a.download = exportResult.value.filename
  document.body.appendChild(a)
  a.click()
  a.remove()
}

async function startExport() {
  exportError.value = ''
  if (exportPassword.value.length < MIN_PASSWORD) { exportError.value = `Use at least ${MIN_PASSWORD} characters.`; return }
  if (exportPassword.value !== exportConfirm.value) { exportError.value = 'The passwords do not match.'; return }
  if (!ks.dataKey) return
  exportBusy.value = true
  exportFraction.value = 0
  await holdWakeLock()
  try {
    const { blob, summary } = await exportBackup({
      ks,
      password: exportPassword.value,
      userId: auth.user?.id,
      onProgress: p => {
        if (p.phase === 'records') {
          exportStatus.value = `Reading ${TYPE_LABELS[p.type].toLowerCase()}…`
          exportFraction.value = 0.4 * p.step / p.steps
        } else if (p.phase === 'media') {
          exportStatus.value = `Packing attachment ${p.step} of ${p.steps}…`
          exportFraction.value = 0.4 + 0.55 * p.step / p.steps
        } else {
          exportStatus.value = 'Encrypting…'
          exportFraction.value = 0.97
        }
      },
    })
    const total = Object.values(summary.counts).reduce((a, b) => a + b, 0)
    exportResult.value = { blob, summary, total, filename: filename() }
    exportPassword.value = ''
    exportConfirm.value = ''
    saveExport()
  } catch (e) {
    console.error('[backup] export failed', e)
    exportError.value = 'The backup could not be created. Check your connection and try again.'
  } finally {
    exportBusy.value = false
    releaseWakeLock()
  }
}

function resetExport() {
  if (exportUrl) URL.revokeObjectURL(exportUrl)
  exportUrl = null
  exportResult.value = null
}

// Import

const importFile = ref(null)
const importPassword = ref('')
const importError = ref('')
const opening = ref(false)
const backup = ref(null)
const importBusy = ref(false)
const importStatus = ref('')
const importFraction = ref(0)
const importResult = ref(null)

const anyBusy = computed(() => exportBusy.value || importBusy.value)

function onPickFile(e) {
  importFile.value = e.target.files?.[0] ?? null
  importError.value = ''
  e.target.value = ''
}

async function openImport() {
  if (!importFile.value || !importPassword.value || opening.value) return
  importError.value = ''
  opening.value = true
  try {
    backup.value = await readBackup(importFile.value, importPassword.value)
    importPassword.value = ''
  } catch (e) {
    importError.value = e instanceof BackupError ? e.message : 'The file could not be read.'
  } finally {
    opening.value = false
  }
}

const previewRows = computed(() =>
  TYPES.map(t => ({ type: t.type, label: TYPE_LABELS[t.type], count: backup.value?.data.records?.[t.type]?.length ?? 0 }))
    .filter(r => r.count > 0)
)

async function startImport() {
  if (!backup.value || !ks.dataKey) return
  importBusy.value = true
  importFraction.value = 0
  await holdWakeLock()
  try {
    importResult.value = await importBackup({
      ks,
      backup: backup.value,
      userId: auth.user?.id,
      onProgress: p => {
        if (p.phase === 'records') {
          importStatus.value = p.total
            ? `Importing ${TYPE_LABELS[p.type].toLowerCase()} (${p.done} of ${p.total})…`
            : `Checking ${TYPE_LABELS[p.type].toLowerCase()}…`
          importFraction.value = 0.7 * ((p.step - 1) + (p.total ? p.done / p.total : 1)) / p.steps
        } else {
          importStatus.value = `Uploading attachment ${p.done} of ${p.total}…`
          importFraction.value = 0.7 + 0.3 * p.done / p.total
        }
      },
    })
    backup.value = null
    syncStore.trigger()
  } catch (e) {
    console.error('[backup] import failed', e)
    importError.value = 'The import stopped because of an error. Records imported so far are kept; importing the file again skips them.'
    backup.value = null
  } finally {
    importBusy.value = false
    releaseWakeLock()
  }
}

const importTotals = computed(() => {
  const totals = { created: 0, skipped: 0, failed: 0 }
  for (const c of Object.values(importResult.value?.types ?? {})) {
    totals.created += c.created; totals.skipped += c.skipped; totals.failed += c.failed
  }
  return totals
})

const resultRows = computed(() =>
  TYPES.map(t => ({ type: t.type, label: TYPE_LABELS[t.type], ...(importResult.value?.types[t.type] ?? {}) }))
    .filter(r => r.created || r.skipped || r.failed)
)

function resetImport() {
  backup.value = null
  importResult.value = null
  importFile.value = null
  importPassword.value = ''
  importError.value = ''
}

onUnmounted(() => {
  if (exportUrl) URL.revokeObjectURL(exportUrl)
  releaseWakeLock()
})
</script>
