<template>
    <div class="pb-nav">
        <TopBar title="MoodyDuck" />
        <div class="px-4 space-y-3 py-4">
            <!-- Stats row -->
            <div class="grid grid-cols-2 gap-3">
                <StatCard label="Total entries" :value="stats ? String(stats.total) : '—'" icon="ph ph-book-open" color="bg-clay-50 text-clay-700" />
                <StatCard label="Day streak" :value="stats ? `${stats.streak} days` : '—'" icon="ph ph-flame" color="bg-amber-50 text-amber-700" />
                <StatCard v-if="stats?.closest_mood" :label="`Avg mood (7d)`" :value="stats.closest_mood.name || '—'" :icon="stats.closest_mood.icon || 'ph ph-smiley'" :icon-color="stats.closest_mood.color" color="bg-sage-50 text-sage-700" />
                <StatCard v-if="stats?.top_activity" :label="`Top activity (7d)`" :value="stats.top_activity.name || '—'" :sub="`${stats.top_activity.count}×`" :icon="stats.top_activity.icon || 'ph ph-star'" :icon-color="stats.top_activity.color" color="bg-violet-50 text-violet-700" />
            </div>
            <!-- Year in review (December & January only) -->
            <RouterLink v-if="showYearReview" :to="`/journal/history/year/${reviewYear}/story`" class="flex items-center gap-4 rounded-2xl bg-clay-600 text-white shadow-sm p-4 hover:bg-clay-700 transition-colors">
            <div class="w-11 h-11 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                <i class="ph ph-receipt text-2xl"></i>
            </div>
            <div class="flex-1 min-w-0">
                <p class="font-semibold">Your {{ reviewYear }} in review</p>
                <p class="text-sm text-white/75">Play your year as a story, then share it</p>
            </div>
            <i class="ph ph-caret-right text-white/70"></i>
            </RouterLink>
            <!-- Apps grid -->
            <div v-if="appItems.length"
                 class="bg-white rounded-2xl border border-stone-100 shadow-sm p-4">
                <p class="text-xs font-semibold text-stone-400 uppercase tracking-wider mb-3">Apps</p>
                <div class="grid grid-cols-4 gap-2">
                    <RouterLink v-for="item in appItems" :key="item.to" :to="item.to" class="flex flex-col items-center gap-1.5 py-3 rounded-xl hover:bg-stone-50 transition-colors">
                    <i :class="[item.icon, 'text-2xl text-stone-600']"></i>
                    <span class="text-xs font-medium text-stone-600">{{ item.label }}</span>
                    </RouterLink>
                </div>
            </div>
            <!-- Quick actions -->
            <div class="bg-white rounded-2xl border border-stone-100 shadow-sm p-4">
                <p class="text-xs font-semibold text-stone-400 uppercase tracking-wider mb-3">Quick add</p>
                <div class="flex gap-3">
                    <RouterLink to="/mood/new" class="flex-1 flex flex-col items-center gap-1.5 p-3 rounded-xl bg-clay-50 hover:bg-clay-100 transition-colors">
                    <i class="ph ph-smiley text-2xl text-clay-600"></i>
                    <span class="text-xs font-medium text-clay-700">Mood</span>
                    </RouterLink>
                    <RouterLink to="/journal/dreams/new" class="flex-1 flex flex-col items-center gap-1.5 p-3 rounded-xl bg-blue-50 hover:bg-blue-100 transition-colors">
                    <i class="ph ph-moon-stars text-2xl text-blue-600"></i>
                    <span class="text-xs font-medium text-blue-700">Dream</span>
                    </RouterLink>
                    <RouterLink to="/journal/cbt/new" class="flex-1 flex flex-col items-center gap-1.5 p-3 rounded-xl bg-purple-50 hover:bg-purple-100 transition-colors">
                    <i class="ph ph-brain text-2xl text-purple-600"></i>
                    <span class="text-xs font-medium text-purple-700">Thought</span>
                    </RouterLink>
                    <RouterLink to="/health/logs/new" class="flex-1 flex flex-col items-center gap-1.5 p-3 rounded-xl bg-green-50 hover:bg-green-100 transition-colors">
                    <i class="ph ph-heartbeat text-2xl text-green-600"></i>
                    <span class="text-xs font-medium text-green-700">Health</span>
                    </RouterLink>
                </div>
            </div>
            <!-- Recent moods -->
            <div v-if="recent.length"
                 class="bg-white rounded-2xl border border-stone-100 shadow-sm">
                <div class="flex items-center justify-between px-4 pt-4 pb-2">
                    <p class="text-xs font-semibold text-stone-400 uppercase tracking-wider">Recent</p>
                    <RouterLink to="/mood" class="text-xs text-clay-600 font-medium">See all</RouterLink>
                </div>
                <ul class="divide-y divide-stone-50">
                    <li v-for="s in recent" :key="s.id">
                        <RouterLink :to="`/mood/${s.id}`" class="flex items-center gap-3 px-4 py-3 hover:bg-stone-50 transition-colors">
                        <div class="w-10 h-10 rounded-full bg-stone-100 flex items-center justify-center shrink-0">
                            <i :class="s.mood?.icon || 'ph ph-smiley'"
                               :style="s.mood?.color ? `color:${s.mood.color}` : ''"
                               class="text-xl"></i>
                        </div>
                        <div class="flex-1 min-w-0">
                            <p class="text-sm font-medium text-stone-800 truncate">{{ s.mood?.name || s.title || '—' }}</p>
                            <p class="text-xs text-stone-400">{{ fmtDate(s.timestamp) }}</p>
                        </div>
                        <i class="ph ph-caret-right text-stone-300"></i>
                        </RouterLink>
                    </li>
                </ul>
            </div>
        </div>
        <BottomNav />
    </div>
</template>
<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import TopBar from '@/components/TopBar.vue'
import BottomNav from '@/components/BottomNav.vue'
import { getDashboard } from '@/api/mood'
import { dbGetAll } from '@/lib/db'
import { decryptActivities, isPrivateActivity, statusActivityIds } from '@/lib/privacy'
import { useKeystoreStore } from '@/stores/keystore'
import { usePluginsStore } from '@/stores/plugins'
import { useSyncStore } from '@/stores/sync'
import { isReviewSeason, reviewYear as currentReviewYear } from '@/history/yearReview'

const reviewYear = currentReviewYear()

const ks = useKeystoreStore()
const pluginsStore = usePluginsStore()
const syncStore = useSyncStore()
const appItems = computed(() => pluginsStore.orderedVisibleNavItems.filter(i => i.to !== '/' && i.to !== '/me'))
const rawStats = ref(null)
const stats = ref(null)
const recent = ref([])
const rawMoods = ref([])
const rawActivities = ref([])
const rawCategories = ref([])
const rawStatuses = ref([])
const showYearReview = computed(() => isReviewSeason()
  && rawStatuses.value.some(s => new Date(s.timestamp).getFullYear() === reviewYear))

// Most frequent non-private activity over the last 7 days. Computed here
// because entries keep their activity ids in the encrypted payload, so the
// server neither sees them nor knows which activities are private.
function topActivity(statuses, activityMap) {
  const since = Date.now() - 7 * 86400000
  const counts = {}
  for (const st of statuses) {
    if (new Date(st.timestamp).getTime() < since) continue
    for (const id of new Set(statusActivityIds(st))) {
      const a = activityMap[id]
      if (!a || isPrivateActivity(a)) continue
      counts[id] = (counts[id] ?? 0) + 1
    }
  }
  const [topId, count] = Object.entries(counts).sort((x, y) => y[1] - x[1])[0] ?? []
  if (topId == null) return null
  const a = activityMap[topId]
  return { id: a.id, count, name: a.name, icon: a.icon, color: a.color }
}

function fmtDate(ts) {
  return new Date(ts).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
}

async function applyDecryption() {
  const [decryptedMoods, decryptedActivities, decryptedStatuses] = await Promise.all([
    ks.decryptAll(rawMoods.value),
    decryptActivities(ks, rawActivities.value, rawCategories.value),
    ks.decryptAll(rawStatuses.value),
  ])
  const moodMap = Object.fromEntries(decryptedMoods.map(m => [m.id, m]))
  const activityMap = Object.fromEntries(decryptedActivities.map(a => [a.id, a]))
  if (window.Android?.cacheMoods) {
    const sorted = [...decryptedMoods].sort((a, b) => (Number(b.value) || 0) - (Number(a.value) || 0))
    window.Android.cacheMoods(JSON.stringify(sorted.map(m => ({ id: m.id, name: m.name || '' }))))
  }

  recent.value = decryptedStatuses.slice(0, 5).map(st => ({
    ...st,
    mood: moodMap[st.mood_id != null ? Number(st.mood_id) : st.mood] ?? null,
  }))

  if (rawStats.value) {
    const s = { ...rawStats.value }
    if (s.closest_mood?.id) {
      const m = moodMap[s.closest_mood.id]
      if (m) s.closest_mood = { ...s.closest_mood, name: m.name, icon: m.icon, color: m.color }
    }
    s.top_activity = topActivity(decryptedStatuses, activityMap)
    stats.value = s
  }
}

async function loadFromDB() {
  const [ss, ms, as, cs] = await Promise.all([
    dbGetAll('statuses'),
    dbGetAll('moods'),
    dbGetAll('activities'),
    dbGetAll('activity_categories'),
  ])
  rawStatuses.value = ss.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
  rawMoods.value = ms
  rawActivities.value = as
  rawCategories.value = cs
  await applyDecryption()
}

watch(() => ks.dataKey, key => { if (key) applyDecryption() })
watch(() => syncStore.revision, () => loadFromDB())

onMounted(async () => {
  await Promise.all([
    loadFromDB().catch(() => {}),
    getDashboard().then(s => {
      rawStats.value = s
      stats.value = { ...s, top_activity: null }
      return applyDecryption()
    }).catch(() => {}),
  ])
})
</script>
<script>
// Inline stat card to keep this file self-contained
import { defineComponent, h } from 'vue'
const StatCard = defineComponent({
  props: ['label', 'value', 'icon', 'color', 'iconColor', 'sub'],
  setup(props) {
    return () => h('div', { class: `rounded-2xl border border-stone-100 shadow-sm p-4 bg-white` }, [
      h('div', { class: 'flex items-start justify-between' }, [
        h('div', [
          h('p', { class: 'text-xs font-medium text-stone-400' }, props.label),
          h('p', { class: 'text-xl font-bold text-stone-800 mt-0.5 leading-tight' }, props.value),
          props.sub ? h('p', { class: 'text-xs text-stone-400 mt-0.5' }, props.sub) : null,
        ]),
        h('i', {
          class: `${props.icon} text-2xl`,
          style: props.iconColor ? `color:${props.iconColor}` : '',
        }),
      ]),
    ])
  },
})
export default { components: { StatCard } }
</script>
