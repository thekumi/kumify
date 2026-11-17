<template>
    <div class="pb-nav">
        <TopBar :title="mood?.name || 'Entry'" :back="true">
        <template #actions>
            <RouterLink :to="`/mood/${id}/edit`" class="w-8 h-8 flex items-center justify-center rounded-full hover:bg-stone-100 transition-colors">
            <i class="ph ph-pencil-simple text-stone-600"></i>
            </RouterLink>
        </template>
        </TopBar>
        <div v-if="loading" class="flex justify-center py-16">
            <div class="w-8 h-8 border-4 border-clay-200 border-t-clay-600 rounded-full animate-spin"></div>
        </div>
        <div v-else-if="status" class="px-4 py-4 space-y-3">
            <div class="bg-white rounded-2xl border border-stone-100 shadow-sm p-5 flex items-center gap-4">
                <div class="w-16 h-16 rounded-2xl flex items-center justify-center shrink-0"
                     :style="mood?.color ? `background:${mood.color}22` : 'background:#f5f5f4'">
                    <i :class="mood?.icon ? `ph ${mood.icon}` : 'ph ph-smiley'"
                       :style="mood?.color ? `color:${mood.color}` : 'color:#a8a29e'"
                       class="text-4xl"></i>
                </div>
                <div>
                    <p class="text-xl font-bold text-stone-800">{{ mood?.name || '—' }}</p>
                    <p class="text-sm text-stone-400 mt-0.5">{{ fmtDate(status.timestamp) }}</p>
                </div>
            </div>
            <div v-if="status.title || status.text"
                 class="bg-white rounded-2xl border border-stone-100 shadow-sm p-5">
                <h2 v-if="status.title" class="font-semibold text-stone-800 mb-2">{{ status.title }}</h2>
                <p v-if="status.text"
                   class="text-stone-600 text-sm whitespace-pre-wrap leading-relaxed">{{ status.text }}</p>
            </div>
            <div v-if="decryptedActivities.length"
                 class="bg-white rounded-2xl border border-stone-100 shadow-sm p-5">
                <p class="text-xs font-semibold text-stone-400 uppercase tracking-wider mb-3">Activities</p>
                <div class="flex flex-wrap gap-2">
                    <span v-for="a in decryptedActivities"
                          :key="a.id"
                          class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-stone-100 text-stone-700 text-sm font-medium">
                        <i :class="a.icon ? `ph ${a.icon}` : 'ph ph-check'"
                           :style="a.color ? `color:${a.color}` : ''"
                           class="text-base"></i>
                        {{ a.name || '—' }}
                    </span>
                </div>
            </div>
            <div v-if="statusProperties.length"
                 class="bg-white rounded-2xl border border-stone-100 shadow-sm p-5">
                <p class="text-xs font-semibold text-stone-400 uppercase tracking-wider mb-3">Properties</p>
                <div class="flex flex-wrap gap-2">
                    <span v-for="sp in statusProperties"
                          :key="sp.name"
                          class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-stone-100 text-stone-700 text-sm font-medium">
                        {{ sp.name }}
                        <span class="text-stone-400">·</span>
                        <span v-if="sp.type === 'boolean'">{{ sp.value ? 'Yes' : 'No' }}</span>
                        <span v-else>{{ sp.value }}</span>
                    </span>
                </div>
            </div>
            <div v-if="status.attachments?.length"
                 class="bg-white rounded-2xl border border-stone-100 shadow-sm p-4">
                <div class="flex items-center justify-between mb-3">
                    <p class="text-xs font-semibold text-stone-400 uppercase tracking-wider">Attachments</p>
                    <button v-if="mightHavePrivate"
                            type="button"
                            @click="togglePrivate"
                            class="flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg border transition-colors"
                            :class="showPrivate ? 'border-amber-300 bg-amber-50 text-amber-700' : 'border-stone-200 text-stone-400 hover:text-stone-600'">
                        <i :class="showPrivate ? 'ph ph-lock-simple-open' : 'ph ph-lock-simple'"
                           class="text-sm"></i>
                        Private
                    </button>
                </div>
                <MediaGallery :attachments="status.attachments" :dataKey="ks.dataKey" :showPrivate="showPrivate" />
            </div>
            <PrivateAuthModal :show="authPending" @verified="onAuthVerified" @cancel="authPending = false" />
            <button type="button"
                    @click="remove"
                    class="w-full py-3 rounded-xl border border-red-100 bg-red-50 text-red-600 text-sm font-medium hover:bg-red-100 transition-colors mt-2">
                Delete entry
            </button>
        </div>
        <BottomNav />
    </div>
</template>
<script setup>
import { ref, onMounted, computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import TopBar from '@/components/TopBar.vue'
import BottomNav from '@/components/BottomNav.vue'
import MediaGallery from '@/components/MediaGallery.vue'
import PrivateAuthModal from '@/components/PrivateAuthModal.vue'
import { getStatus } from '@/api/mood'
import { useKeystoreStore } from '@/stores/keystore'
import { dbGet, dbGetAll } from '@/lib/db'
import { deleteOrQueue } from '@/lib/offlineMutation'

const ks = useKeystoreStore()
const route = useRoute()
const router = useRouter()
const id = route.params.id
const status = ref(null)
const showPrivate = ref(false)
const authPending = ref(false)

const mightHavePrivate = computed(() =>
  status.value?.attachments?.some(a => a.encrypted_payload?.v === 2)
)

function togglePrivate() {
  if (showPrivate.value) { showPrivate.value = false; return }
  if (!ks.lockConfigured) { showPrivate.value = true; return }
  authPending.value = true
}

function onAuthVerified() { authPending.value = false; showPrivate.value = true }
const rawMoods = ref([])
const rawActivities = ref([])
const rawProperties = ref([])
const decryptedMoods = ref([])
const decryptedActivities = ref([])
const decryptedProperties = ref([])
const loading = ref(true)

const propertyMap = computed(() => Object.fromEntries(decryptedProperties.value.map(p => [p.id, p])))

const statusProperties = computed(() => {
  const props = status.value?.properties
  if (!props || typeof props !== 'object') return []
  return Object.entries(props)
    .map(([idStr, value]) => {
      const p = propertyMap.value[Number(idStr)]
      return p ? { name: p.name || '—', type: p.type, value } : null
    })
    .filter(Boolean)
})

const mood = computed(() => {
  const id = status.value?.mood_id != null ? Number(status.value.mood_id) : status.value?.mood
  return decryptedMoods.value.find(m => m.id === id) ?? null
})

function fmtDate(ts) {
  return new Date(ts).toLocaleString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

async function applyDecryption() {
  if (!status.value) return
  const [ds, dm, da, dp] = await Promise.all([
    ks.decrypt(status.value),
    ks.decryptAll(rawMoods.value),
    ks.decryptAll(rawActivities.value),
    ks.decryptAll(rawProperties.value),
  ])
  status.value = ds
  decryptedMoods.value = dm
  decryptedProperties.value = dp
  const rawIds = ds.activity_ids
  const ids = rawIds != null
    ? (Array.isArray(rawIds) ? rawIds : JSON.parse(rawIds)).map(Number)
    : (ds.activities ?? []).map(a => a.id)
  decryptedActivities.value = da.filter(a => ids.includes(a.id))
}

async function remove() {
  if (!confirm('Delete this entry?')) return
  await deleteOrQueue('/statuses/', id, 'statuses')
  router.push('/mood')
}

watch(() => ks.dataKey, (key) => { if (key) applyDecryption() })

onMounted(async () => {
  const [s, m, a, p] = await Promise.all([
    getStatus(id).catch(() => null).then(v => v ?? dbGet('statuses', Number(id))),
    dbGetAll('moods'),
    dbGetAll('activities'),
    dbGetAll('properties'),
  ])
  status.value = s
  rawMoods.value = m
  rawActivities.value = a
  rawProperties.value = p
  await applyDecryption()
  loading.value = false
})
</script>
