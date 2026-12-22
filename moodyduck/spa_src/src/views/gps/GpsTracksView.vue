<template>
    <div class="pb-nav">
        <TopBar title="GPS Tracks" :back="true">
        <template #actions>
            <button type="button"
                    @click="adding = !adding"
                    aria-label="New track"
                    class="w-8 h-8 flex items-center justify-center rounded-full bg-clay-100 hover:bg-clay-200 transition-colors">
                <i class="ph ph-plus text-clay-700"></i>
            </button>
        </template>
        </TopBar>
        <form v-if="adding"
              @submit.prevent="create"
              class="mx-4 mt-4 bg-white rounded-2xl border border-stone-100 shadow-sm p-4 flex gap-2">
            <input v-model="newName"
                   type="text"
                   placeholder="Track name, e.g. Phone"
                   aria-label="Track name"
                   class="flex-1 min-w-0 rounded-xl border border-stone-200 px-3 py-2 text-sm"
                   required />
            <button type="submit"
                    :disabled="saving || !ks.dataKey"
                    class="px-4 py-2 rounded-xl bg-clay-600 text-white text-sm font-medium disabled:opacity-50">
                Create
            </button>
        </form>
        <p v-if="error" class="mx-4 mt-4 text-sm text-red-600">{{ error }}</p>
        <div v-if="loading" class="flex justify-center py-16">
            <div class="w-8 h-8 border-4 border-clay-200 border-t-clay-600 rounded-full animate-spin"></div>
        </div>
        <template v-else>
            <ul v-if="tracks.length"
                class="mx-4 mt-4 bg-white rounded-2xl border border-stone-100 shadow-sm divide-y divide-stone-50 overflow-hidden">
                <li v-for="t in tracks" :key="t.id">
                    <RouterLink :to="`/gps/${t.id}`" class="flex items-center gap-3 px-4 py-3.5 hover:bg-stone-50">
                    <i class="ph ph-path text-2xl text-emerald-600 shrink-0"></i>
                    <div class="flex-1 min-w-0">
                        <p class="font-medium text-stone-800 truncate">{{ t.name }}</p>
                        <p class="text-xs text-stone-400">
                            {{ t.point_count }} {{ t.point_count === 1 ? 'point' : 'points' }}<template v-if="t.last_point_at"> · last {{ formatWhen(t.last_point_at) }}</template>
                        </p>
                    </div>
                    <i class="ph ph-caret-right text-stone-300"></i>
                    </RouterLink>
                </li>
            </ul>
            <div v-else
                 class="mx-4 mt-6 text-center text-sm text-stone-500 space-y-2 px-4">
                <i class="ph ph-map-trifold text-4xl text-stone-300"></i>
                <p>No tracks yet.</p>
                <p class="text-stone-400">
                    Create a track, then add a logger to it to get a URL for a GPS logger app such as GPSLogger for Android.
                    Positions are encrypted for you as they arrive.
                </p>
            </div>
        </template>
        <BottomNav />
    </div>
</template>
<script setup>
import { onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import TopBar from '@/components/TopBar.vue'
import BottomNav from '@/components/BottomNav.vue'
import { useKeystoreStore } from '@/stores/keystore'
import { createTrack, getTracks } from '@/api/gps'
import { formatWhen } from '@/lib/gps'

const ks = useKeystoreStore()
const router = useRouter()
const tracks = ref([])
const raw = ref([])
const loading = ref(true)
const error = ref('')
const adding = ref(false)
const newName = ref('')
const saving = ref(false)

async function decryptNames() {
  tracks.value = await Promise.all(raw.value.map(async t => {
    const d = ks.dataKey ? await ks.decrypt(t) : t
    return { ...t, name: d.name || (ks.dataKey ? 'Unnamed track' : 'Locked') }
  }))
}

async function load() {
  try {
    raw.value = await getTracks()
    await decryptNames()
  } catch {
    error.value = 'Could not load tracks. GPS tracks need a connection.'
  } finally {
    loading.value = false
  }
}

async function create() {
  saving.value = true
  error.value = ''
  try {
    const track = await createTrack({ encrypted_payload: await ks.encryptPayload({ name: newName.value.trim() }) })
    router.push(`/gps/${track.id}/settings`)
  } catch {
    error.value = 'Could not create the track.'
  } finally {
    saving.value = false
  }
}

watch(() => ks.dataKey, key => { if (key) decryptNames() })
onMounted(load)
</script>
