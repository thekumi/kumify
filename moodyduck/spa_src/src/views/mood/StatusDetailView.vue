<template>
    <div class="pb-nav">
        <TopBar :title="mood?.name || 'Entry'" :back="true">
        <template #actions>
            <PrivateToggle v-if="mightHavePrivate" v-model="showPrivate" compact />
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
                        <i v-if="isMarked(a.private)"
                           class="ph ph-lock-simple text-xs text-amber-600"
                           title="Private"></i>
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
                <p class="text-xs font-semibold text-stone-400 uppercase tracking-wider mb-3">Attachments</p>
                <MediaGallery ownerType="status" :attachments="status.attachments" :dataKey="ks.dataKey" :showPrivate="showPrivate" />
            </div>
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
import { useRoute } from 'vue-router'
import { leave } from '@/lib/navigation'
import TopBar from '@/components/TopBar.vue'
import BottomNav from '@/components/BottomNav.vue'
import MediaGallery from '@/components/MediaGallery.vue'
import PrivateToggle from '@/components/PrivateToggle.vue'
import { getStatus } from '@/api/mood'
import { useKeystoreStore } from '@/stores/keystore'
import { dbGet, dbGetAll } from '@/lib/db'
import { deleteOrQueue } from '@/lib/offlineMutation'
import { decryptActivities, isMarked, isPrivateActivity, statusActivityIds } from '@/lib/privacy'

const ks = useKeystoreStore()
const route = useRoute()
const id = route.params.id
const status = ref(null)
const showPrivate = ref(false)
const allActivities = ref([])

// Offered whenever the user has any private activity, not only when this
// entry uses one, so the button itself does not give the entry away.
const mightHavePrivate = computed(() =>
  status.value?.attachments?.some(a => a.encrypted_payload?.v === 2)
    || allActivities.value.some(isPrivateActivity)
)
const rawMoods = ref([])
const rawActivities = ref([])
const rawCategories = ref([])
const rawProperties = ref([])
const decryptedMoods = ref([])
const decryptedActivities = computed(() => {
  if (!status.value) return []
  const ids = statusActivityIds(status.value)
  return allActivities.value.filter(a => ids.includes(a.id) && (showPrivate.value || !isPrivateActivity(a)))
})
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
    decryptActivities(ks, rawActivities.value, rawCategories.value),
    ks.decryptAll(rawProperties.value),
  ])
  status.value = ds
  decryptedMoods.value = dm
  decryptedProperties.value = dp
  allActivities.value = da
}

async function remove() {
  if (!confirm('Delete this entry?')) return
  await deleteOrQueue('/statuses/', id, 'statuses')
  leave('/mood')
}

watch(() => ks.dataKey, (key) => { if (key) applyDecryption() })

onMounted(async () => {
  const [s, m, a, c, p] = await Promise.all([
    getStatus(id).catch(() => null).then(v => v ?? dbGet('statuses', Number(id))),
    dbGetAll('moods'),
    dbGetAll('activities'),
    dbGetAll('activity_categories'),
    dbGetAll('properties'),
  ])
  status.value = s
  rawMoods.value = m
  rawActivities.value = a
  rawCategories.value = c
  rawProperties.value = p
  await applyDecryption()
  loading.value = false
})
</script>
