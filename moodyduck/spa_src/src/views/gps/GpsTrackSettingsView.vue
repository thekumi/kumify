<template>
    <div class="pb-nav">
        <TopBar title="Track Settings" :back="true" />
        <p v-if="error" class="mx-4 mt-4 text-sm text-red-600">{{ error }}</p>
        <div v-if="loading" class="flex justify-center py-16">
            <div class="w-8 h-8 border-4 border-clay-200 border-t-clay-600 rounded-full animate-spin"></div>
        </div>
        <template v-else-if="track">
            <form @submit.prevent="rename"
                  class="mx-4 mt-4 bg-white rounded-2xl border border-stone-100 shadow-sm p-4">
                <label for="track-name"
                       class="text-xs font-semibold text-stone-400 uppercase tracking-wider">Name</label>
                <div class="mt-2 flex gap-2">
                    <input id="track-name"
                           v-model="name"
                           type="text"
                           class="flex-1 min-w-0 rounded-xl border border-stone-200 px-3 py-2 text-sm"
                           required />
                    <button type="submit"
                            :disabled="busy || !ks.dataKey"
                            class="px-4 py-2 rounded-xl bg-clay-600 text-white text-sm font-medium disabled:opacity-50">
                        {{ saved ? 'Saved' : 'Save' }}
                    </button>
                </div>
            </form>
            <section class="mx-4 mt-6">
                <h2 class="text-xs font-semibold text-stone-400 uppercase tracking-wider mb-2">Loggers</h2>
                <p class="text-sm text-stone-500 mb-3">
                    Each logger has its own URL. Anyone who has it can add positions to this track, so keep it private and delete the logger to revoke it.
                    In GPSLogger for Android, use "Log to custom URL" with the template.
                </p>
                <ul v-if="tokens.length"
                    class="bg-white rounded-2xl border border-stone-100 shadow-sm divide-y divide-stone-50 overflow-hidden">
                    <li v-for="t in tokens" :key="t.id" class="px-4 py-3">
                        <div class="flex items-center gap-2">
                            <i class="ph ph-broadcast text-xl text-emerald-600 shrink-0"></i>
                            <p class="flex-1 font-medium text-stone-800 truncate">{{ t.name }}</p>
                            <button type="button"
                                    @click="removeToken(t)"
                                    :aria-label="`Delete logger ${t.name}`"
                                    class="w-8 h-8 flex items-center justify-center rounded-full hover:bg-red-50">
                                <i class="ph ph-trash text-red-500"></i>
                            </button>
                        </div>
                        <p class="text-xs text-stone-400 mt-0.5">
                            {{ t.point_count }} {{ t.point_count === 1 ? 'point' : 'points' }} · {{ t.last_point_at ? `last ${formatWhen(t.last_point_at)}` : 'nothing received yet' }}
                        </p>
                        <code class="block mt-2 text-xs bg-stone-50 rounded-lg px-2 py-1.5 break-all text-stone-600">{{ loggerUrl(trackId, t.token) }}</code>
                        <div class="mt-2 flex gap-2">
                            <button type="button"
                                    @click="copy(loggerUrl(trackId, t.token), `url${t.id}`)"
                                    class="flex-1 py-1.5 rounded-lg border border-stone-200 text-xs font-medium text-stone-600">
                                {{ copied === `url${t.id}` ? 'Copied' : 'Copy URL' }}
                            </button>
                            <button type="button"
                                    @click="copy(loggerUrl(trackId, t.token) + LOGGER_QUERY, `tpl${t.id}`)"
                                    class="flex-1 py-1.5 rounded-lg border border-stone-200 text-xs font-medium text-stone-600">
                                {{ copied === `tpl${t.id}` ? 'Copied' : 'Copy GPSLogger template' }}
                            </button>
                        </div>
                    </li>
                </ul>
                <form @submit.prevent="addToken" class="mt-3 flex gap-2">
                    <input v-model="newToken"
                           type="text"
                           placeholder="Logger name, e.g. Pixel"
                           aria-label="Logger name"
                           class="flex-1 min-w-0 rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm"
                           required />
                    <button type="submit"
                            :disabled="busy || !ks.dataKey"
                            class="px-4 py-2 rounded-xl bg-clay-600 text-white text-sm font-medium disabled:opacity-50">
                        Add logger
                    </button>
                </form>
            </section>
            <section class="mx-4 mt-8 mb-6">
                <button type="button"
                        @click="removeTrack"
                        class="w-full py-3 rounded-xl border border-red-100 bg-red-50 text-red-600 text-sm font-medium hover:bg-red-100 transition-colors">
                    Delete track and all its positions
                </button>
            </section>
        </template>
        <BottomNav />
    </div>
</template>
<script setup>
import { onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import TopBar from '@/components/TopBar.vue'
import BottomNav from '@/components/BottomNav.vue'
import { useKeystoreStore } from '@/stores/keystore'
import {
  LOGGER_QUERY, createToken, deleteToken, deleteTrack, getTokens, getTrack, loggerUrl, updateTrack,
} from '@/api/gps'
import { formatWhen } from '@/lib/gps'

const ks = useKeystoreStore()
const router = useRouter()
const trackId = useRoute().params.id
const track = ref(null)
const rawTokens = ref([])
const tokens = ref([])
const name = ref('')
const newToken = ref('')
const loading = ref(true)
const busy = ref(false)
const saved = ref(false)
const error = ref('')
const copied = ref(null)

async function nameOf(record, fallback) {
  if (!ks.dataKey) return 'Locked'
  return (await ks.decrypt(record)).name || fallback
}

async function decryptAll() {
  if (track.value) name.value = await nameOf(track.value, '')
  tokens.value = await Promise.all(rawTokens.value.map(async t => ({ ...t, name: await nameOf(t, 'Unnamed logger') })))
}

async function load() {
  try {
    ;[track.value, rawTokens.value] = await Promise.all([getTrack(trackId), getTokens(trackId)])
    await decryptAll()
  } catch {
    error.value = 'Could not load this track. GPS tracks need a connection.'
  } finally {
    loading.value = false
  }
}

async function run(action, message) {
  busy.value = true
  error.value = ''
  try {
    await action()
  } catch {
    error.value = message
  } finally {
    busy.value = false
  }
}

function rename() {
  return run(async () => {
    track.value = await updateTrack(trackId, { encrypted_payload: await ks.encryptPayload({ name: name.value.trim() }) })
    saved.value = true
    setTimeout(() => { saved.value = false }, 1500)
  }, 'Could not save the name.')
}

function addToken() {
  return run(async () => {
    const token = await createToken(trackId, { encrypted_payload: await ks.encryptPayload({ name: newToken.value.trim() }) })
    rawTokens.value = [...rawTokens.value, token]
    newToken.value = ''
    await decryptAll()
  }, 'Could not add the logger.')
}

function removeToken(t) {
  if (!confirm(`Delete the logger "${t.name}"? Its URL stops working; positions it already sent are kept.`)) return
  return run(async () => {
    await deleteToken(trackId, t.id)
    rawTokens.value = rawTokens.value.filter(x => x.id !== t.id)
    await decryptAll()
  }, 'Could not delete the logger.')
}

function removeTrack() {
  if (!confirm('Delete this track, its loggers and all its positions? This cannot be undone.')) return
  return run(async () => {
    await deleteTrack(trackId)
    router.replace('/gps')
  }, 'Could not delete the track.')
}

async function copy(text, key) {
  try {
    await navigator.clipboard.writeText(text)
    copied.value = key
    setTimeout(() => { if (copied.value === key) copied.value = null }, 1500)
  } catch {
    error.value = 'Could not copy. Select the URL and copy it by hand.'
  }
}

watch(() => ks.dataKey, key => { if (key) decryptAll() })
onMounted(load)
</script>
