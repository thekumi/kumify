<template>
    <div class="pb-nav">
        <TopBar :title="name" :back="true">
        <template #actions>
            <RouterLink :to="`/gps/${trackId}/settings`" aria-label="Track settings and loggers" class="w-8 h-8 flex items-center justify-center rounded-full hover:bg-stone-100 transition-colors">
            <i class="ph ph-gear-six text-stone-500"></i>
            </RouterLink>
        </template>
        </TopBar>
        <div class="mx-4 mt-4 flex items-center gap-2">
            <button type="button"
                    @click="shiftDay(-1)"
                    aria-label="Previous day"
                    class="w-9 h-9 rounded-full bg-white border border-stone-100 flex items-center justify-center">
                <i class="ph ph-caret-left"></i>
            </button>
            <input v-model="dayInput"
                   type="date"
                   aria-label="Day"
                   class="flex-1 min-w-0 rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm text-center" />
            <button type="button"
                    @click="shiftDay(1)"
                    :disabled="isToday"
                    aria-label="Next day"
                    class="w-9 h-9 rounded-full bg-white border border-stone-100 flex items-center justify-center disabled:opacity-40">
                <i class="ph ph-caret-right"></i>
            </button>
        </div>
        <p v-if="error" class="mx-4 mt-4 text-sm text-red-600">{{ error }}</p>
        <p v-else-if="needsKey" class="mx-4 mt-4 text-sm text-amber-700">Unlock this device to decrypt positions.</p>
        <div v-if="loading" class="flex justify-center py-16">
            <div class="w-8 h-8 border-4 border-clay-200 border-t-clay-600 rounded-full animate-spin"></div>
        </div>
        <template v-else>
            <GpsMap class="mx-4 mt-3" :segments="route.segments" :config="config" :focus="focused" />
            <div v-if="points.length"
                 class="mx-4 mt-3 grid grid-cols-3 gap-2 text-center">
                <div class="bg-white rounded-xl border border-stone-100 py-2">
                    <p class="text-lg font-bold text-stone-800">{{ route.km.toFixed(route.km < 10 ? 2 : 1) }}</p>
                    <p class="text-xs text-stone-400">km</p>
                </div>
                <div class="bg-white rounded-xl border border-stone-100 py-2">
                    <p class="text-lg font-bold text-stone-800">{{ points.length }}</p>
                    <p class="text-xs text-stone-400">points</p>
                </div>
                <div class="bg-white rounded-xl border border-stone-100 py-2">
                    <p class="text-sm font-bold text-stone-800 leading-tight min-h-7 flex items-center justify-center">{{ timeOf(points[0]) }}–{{ timeOf(points[points.length - 1]) }}</p>
                    <p class="text-xs text-stone-400">time</p>
                </div>
            </div>
            <p v-if="truncated"
               class="mx-4 mt-2 text-xs text-amber-700">This day has more points than can be shown at once; only the first ones are drawn.</p>
            <p v-if="skipped"
               class="mx-4 mt-2 text-xs text-stone-400">{{ skipped }} {{ skipped === 1 ? 'point' : 'points' }} without a usable position not shown.</p>
            <section v-if="points.length" class="mx-4 mt-4 mb-4">
                <h2 class="text-xs font-semibold text-stone-400 uppercase tracking-wider mb-2">Points</h2>
                <ul class="bg-white rounded-2xl border border-stone-100 shadow-sm divide-y divide-stone-50 overflow-hidden">
                    <li v-for="p in shownPoints" :key="p.id ?? p.t.getTime()">
                        <button type="button"
                                @click="focused = focused === p ? null : p"
                                class="w-full text-left px-4 py-2.5 hover:bg-stone-50"
                                :class="focused === p ? 'bg-blue-50' : ''">
                            <span class="flex items-baseline justify-between gap-2">
                                <span class="font-medium text-stone-800 text-sm">{{ timeOf(p, true) }}</span>
                                <span class="text-xs text-stone-400 tabular-nums">{{ p.lat.toFixed(5) }}, {{ p.lon.toFixed(5) }}</span>
                            </span>
                            <span v-if="telemetry(p)"
                                  class="block text-xs text-stone-500 mt-0.5">{{ telemetry(p) }}</span>
                        </button>
                    </li>
                </ul>
                <button v-if="shownPoints.length < points.length"
                        type="button"
                        @click="limit += 200"
                        class="w-full mt-2 py-2 text-sm text-clay-600">
                    Show more ({{ points.length - shownPoints.length }} left)
                </button>
            </section>
        </template>
        <BottomNav />
    </div>
</template>
<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import TopBar from '@/components/TopBar.vue'
import BottomNav from '@/components/BottomNav.vue'
import GpsMap from '@/components/GpsMap.vue'
import { useKeystoreStore } from '@/stores/keystore'
import { getGPSConfig, getTrack, getTrackPoints } from '@/api/gps'
import { dayRange, decryptGPSPoints, segmentTrack } from '@/lib/gps'

const ks = useKeystoreStore()
const trackId = useRoute().params.id
const track = ref(null)
const name = ref('Track')
const config = ref(null)
const day = ref(new Date())
const rawPoints = ref([])
const points = ref([])
const truncated = ref(false)
const loading = ref(true)
const error = ref('')
const focused = ref(null)
const limit = ref(200)

function isoDay(d) {
  const pad = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

const dayInput = computed({
  get: () => isoDay(day.value),
  set: v => {
    const [y, m, d] = v.split('-').map(Number)
    if (y && m && d) day.value = new Date(y, m - 1, d)
  },
})
const isToday = computed(() => isoDay(day.value) >= isoDay(new Date()))
const route = computed(() => segmentTrack(points.value))
const shownPoints = computed(() => points.value.slice(0, limit.value))
const needsKey = computed(() => rawPoints.value.some(p => p.encrypted_payload) && !ks.userPrivateKey)
const skipped = computed(() => (ks.userPrivateKey ? rawPoints.value.length - points.value.length : 0))

function shiftDay(n) {
  const d = new Date(day.value)
  d.setDate(d.getDate() + n)
  day.value = d
}

function timeOf(p, seconds = false) {
  return p.t.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', ...(seconds ? { second: '2-digit' } : {}) })
}

function telemetry(p) {
  const parts = []
  if (p.alt !== null) parts.push(`${Math.round(p.alt)} m alt.`)
  if (p.speed !== null) parts.push(`${p.speed.toFixed(1)} m/s`)
  if (p.accuracy !== null) parts.push(`±${Math.round(p.accuracy)} m`)
  if (p.battery !== null) parts.push(`${Math.round(p.battery)}% battery`)
  if (p.satellites !== null) parts.push(`${p.satellites} sat.`)
  return parts.join(' · ')
}

async function decrypt() {
  points.value = await decryptGPSPoints(ks.userPrivateKey, rawPoints.value)
}

async function loadDay() {
  loading.value = true
  error.value = ''
  focused.value = null
  limit.value = 200
  try {
    const { from, to } = dayRange(day.value)
    const data = await getTrackPoints(trackId, from, to)
    rawPoints.value = data.points
    truncated.value = data.truncated
    await decrypt()
  } catch {
    error.value = 'Could not load this day. GPS tracks need a connection.'
    rawPoints.value = []
    points.value = []
  } finally {
    loading.value = false
  }
}

async function decryptName() {
  if (!track.value) return
  const d = ks.dataKey ? await ks.decrypt(track.value) : track.value
  name.value = d.name || 'Unnamed track'
}

onMounted(async () => {
  try {
    ;[track.value, config.value] = await Promise.all([getTrack(trackId), getGPSConfig()])
    await decryptName()
    // Open on the last day with positions
    if (track.value.last_point_at) day.value = new Date(track.value.last_point_at)
  } catch {
    error.value = 'Could not load this track.'
    loading.value = false
    return
  }
  await loadDay()
  watch(day, loadDay)
})

watch(() => ks.dataKey, key => { if (key) decryptName() })
watch(() => ks.userPrivateKey, key => { if (key) decrypt() })
</script>
