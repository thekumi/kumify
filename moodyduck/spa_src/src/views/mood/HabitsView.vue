<template>
    <div class="pb-nav">
        <TopBar title="Habits" :back="true">
        <template #actions>
            <PrivateToggle v-if="hasPrivate" v-model="showPrivate" compact />
            <button type="button"
                    @click="openNew"
                    class="w-8 h-8 flex items-center justify-center rounded-full bg-amber-100 hover:bg-amber-200 transition-colors">
                <i class="ph ph-plus text-amber-700"></i>
            </button>
        </template>
        </TopBar>
        <div v-if="loading" class="flex justify-center py-16">
            <div class="w-8 h-8 border-4 border-amber-200 border-t-amber-600 rounded-full animate-spin"></div>
        </div>
        <div v-else-if="!visibleHabits.length"
             class="flex flex-col items-center py-20 text-center px-6">
            <i class="ph ph-check-circle text-6xl text-stone-300 mb-4"></i>
            <p class="text-stone-500 font-medium">No habits defined yet</p>
            <button type="button"
                    @click="openNew"
                    class="mt-4 px-5 py-2.5 bg-amber-600 text-white rounded-xl text-sm font-medium hover:bg-amber-700 transition-colors">
                Add habit
            </button>
        </div>
        <ul v-else class="mx-4 mt-4 space-y-2">
            <li v-for="h in visibleHabits"
                :key="h.id"
                class="bg-white rounded-2xl border border-stone-100 shadow-sm p-4 flex items-center gap-3">
                <div class="w-10 h-10 rounded-full flex items-center justify-center shrink-0"
                     :style="activityOf(h)?.color ? `background:${activityOf(h).color}22` : 'background:#f5f5f4'">
                    <i :class="activityOf(h)?.icon || 'ph ph-check-circle'"
                       :style="activityOf(h)?.color ? `color:${activityOf(h).color}` : 'color:#a8a29e'"
                       class="text-xl"></i>
                </div>
                <div class="flex-1 min-w-0">
                    <p class="font-medium text-stone-800 truncate flex items-center gap-1.5">
                        <span class="truncate">{{ activityOf(h)?.name ?? '—' }}</span>
                        <i v-if="isPrivateHabit(h, activityMap)"
                           class="ph ph-lock-simple text-amber-600 text-sm shrink-0"
                           title="Private"></i>
                    </p>
                    <p class="text-xs text-stone-300">
                        <span v-if="h.negative" class="text-rose-400">avoid ·</span>
                        <span v-if="h.goal && typeof h.goal === 'object'">{{ h.goal.target_count }}× {{ h.goal.period }}</span>
                    </p>
                </div>
                <button type="button"
                        @click="logHabit(h)"
                        title="Log"
                        class="w-8 h-8 flex items-center justify-center rounded-full bg-amber-50 border border-amber-200 text-amber-700 hover:bg-amber-100 transition-colors text-sm font-bold shrink-0">
                    ✓
                </button>
                <button type="button"
                        @click="openEdit(h)"
                        title="Edit"
                        class="w-8 h-8 flex items-center justify-center rounded-full hover:bg-stone-100 transition-colors shrink-0">
                    <i class="ph ph-pencil-simple text-stone-400"></i>
                </button>
            </li>
        </ul>
        <div v-if="sheet"
             class="fixed inset-0 bg-black/30 z-[60] flex items-end"
             @click.self="sheet = null">
            <div class="bg-white w-full rounded-t-3xl px-6 pt-6 pb-sheet space-y-4">
                <h2 class="text-lg font-semibold text-stone-800">{{ sheet.id ? 'Edit Habit' : 'New Habit' }}</h2>
                <div>
                    <p class="text-xs text-stone-400 mb-2">Activity</p>
                    <div v-if="pickerActivities.length"
                         class="max-h-44 overflow-y-auto rounded-xl border border-stone-100">
                        <div class="grid grid-cols-3 gap-2 p-2">
                            <button v-for="a in pickerActivities"
                                    :key="a.id"
                                    type="button"
                                    @click="sheet.activityId = a.id"
                                    class="flex flex-col items-center gap-1 p-2 rounded-xl border transition-all"
                                    :class="sheet.activityId === a.id
                  ? 'border-amber-300 bg-amber-50'
                  : 'border-transparent hover:border-stone-100 hover:bg-stone-50'">
                                <i :class="a.icon || 'ph ph-check'"
                                   :style="a.color ? `color:${a.color}` : ''"
                                   class="text-2xl"></i>
                                <span class="text-xs text-stone-600 truncate w-full text-center">{{ a.name || '—' }}</span>
                            </button>
                        </div>
                    </div>
                    <p v-else-if="!activities.length" class="text-sm text-stone-400 py-2">
                        <RouterLink to="/mood/settings/activities" class="text-amber-600 underline">Add activities</RouterLink> first.
                    </p>
                </div>
                <div class="space-y-2">
                    <label class="flex items-center gap-2 cursor-pointer select-none">
                        <input type="checkbox"
                               v-model="sheet.negative"
                               class="rounded accent-rose-600" />
                        <span class="text-sm text-stone-600">Negative habit <span class="text-stone-400">(score for <em>not</em> doing it)</span></span>
                    </label>
                    <label class="flex items-center gap-2 select-none"
                           :class="sheetActivityPrivate ? 'opacity-60' : 'cursor-pointer'">
                        <input type="checkbox"
                               :checked="sheet.private || sheetActivityPrivate"
                               :disabled="sheetActivityPrivate"
                               @change="sheet.private = $event.target.checked"
                               class="rounded accent-amber-600" />
                        <span class="text-sm text-stone-600">
                            Private habit
                            <span class="text-stone-400">{{ sheetActivityPrivate ? '(its activity or category is private)' : '(hidden until you unlock private items)' }}</span>
                        </span>
                    </label>
                    <label class="flex items-center gap-2 cursor-pointer select-none">
                        <input type="checkbox"
                               v-model="sheet.goalEnabled"
                               class="rounded accent-amber-600" />
                        <span class="text-sm text-stone-600">Set a goal</span>
                    </label>
                    <div v-if="sheet.goalEnabled" class="flex items-center gap-2">
                        <div class="flex gap-0.5 bg-stone-100 rounded-xl p-0.5">
                            <button type="button"
                                    v-for="p in ['daily','weekly','monthly']"
                                    :key="p"
                                    @click="sheet.goalPeriod = p"
                                    class="text-xs px-2.5 py-1.5 rounded-lg capitalize font-medium transition-colors"
                                    :class="sheet.goalPeriod === p ? 'bg-white shadow-sm text-stone-800' : 'text-stone-400'">
                                {{ p }}
                            </button>
                        </div>
                        <input type="number"
                               v-model.number="sheet.goalCount"
                               min="1"
                               max="99"
                               class="w-14 px-2 py-2 rounded-xl border border-stone-200 text-center text-sm text-stone-800 bg-stone-50 focus:outline-none focus:ring-2 focus:ring-amber-400" />
                        <span class="text-sm text-stone-400">× / {{ sheet.goalPeriod === 'daily' ? 'day' : sheet.goalPeriod === 'weekly' ? 'week' : 'month' }}</span>
                    </div>
                </div>
                <p v-if="sheetError"
                   class="text-sm text-red-600 bg-red-50 rounded-xl px-3 py-2">{{ sheetError }}</p>
                <div class="flex gap-3">
                    <button v-if="sheet.id"
                            @click="removeHabit(sheet)"
                            type="button"
                            class="py-3 px-4 rounded-xl border border-red-100 bg-red-50 text-red-600 text-sm font-medium hover:bg-red-100 transition-colors">
                        Delete
                    </button>
                    <button type="button"
                            @click="sheet = null"
                            class="flex-1 py-3 rounded-xl border border-stone-200 text-stone-600 text-sm font-medium hover:bg-stone-50 transition-colors">Cancel</button>
                    <button type="button"
                            @click="saveHabit"
                            :disabled="!sheet.activityId || sheetSaving"
                            class="flex-1 py-3 rounded-xl bg-amber-600 text-white text-sm font-medium hover:bg-amber-700 transition-colors disabled:opacity-50">
                        {{ sheetSaving ? 'Saving…' : (sheet.id ? 'Save' : 'Create') }}
                    </button>
                </div>
            </div>
        </div>
        <BottomNav />
    </div>
</template>
<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useBackHandler } from '@/lib/navigation'
import TopBar from '@/components/TopBar.vue'
import BottomNav from '@/components/BottomNav.vue'
import PrivateToggle from '@/components/PrivateToggle.vue'
import { decryptActivities, isMarked, isPrivateActivity, isPrivateHabit } from '@/lib/privacy'
import { useKeystoreStore } from '@/stores/keystore'
import { createOrQueue, saveEncryptedOrQueue, deleteOrQueue } from '@/lib/offlineMutation'
import { dbGetAll } from '@/lib/db'

const ks = useKeystoreStore()
const habits = ref([])
const activities = ref([])
const raw = ref([])
const rawActivities = ref([])
const rawCategories = ref([])
const activityMap = ref({})
const loading = ref(true)
const sheet = ref(null)
useBackHandler(() => sheet.value, () => { sheet.value = null })
const sheetSaving = ref(false)
const sheetError = ref('')
const showPrivate = ref(false)

function activityOf(h) { return activityMap.value[h.activity_id] ?? null }

const hasPrivate = computed(() =>
  activities.value.some(isPrivateActivity) || habits.value.some(h => isPrivateHabit(h, activityMap.value))
)
const visibleHabits = computed(() =>
  showPrivate.value ? habits.value : habits.value.filter(h => !isPrivateHabit(h, activityMap.value))
)
// Keep the habit's current activity selectable even while private ones are hidden.
const pickerActivities = computed(() =>
  activities.value.filter(a => showPrivate.value || !isPrivateActivity(a) || a.id === sheet.value?.activityId)
)
const sheetActivityPrivate = computed(() => isPrivateActivity(activityMap.value[sheet.value?.activityId]))

async function applyDecryption() {
  habits.value = await ks.decryptAll(raw.value)
  activities.value = await decryptActivities(ks, rawActivities.value, rawCategories.value)
  activityMap.value = Object.fromEntries(activities.value.map(a => [a.id, a]))
}

watch(() => ks.dataKey, (key) => { if (key) applyDecryption() })

function openNew() {
  sheet.value = { activityId: null, negative: false, private: false, goalEnabled: false, goalPeriod: 'weekly', goalCount: 1 }
  sheetError.value = ''
}

function openEdit(h) {
  const rawHabit = raw.value.find(r => r.id === h.id)
  const goal = (h.goal && typeof h.goal === 'object') ? h.goal : null
  sheet.value = {
    id: h.id, _raw: rawHabit,
    activityId: h.activity_id ?? null,
    negative: !!h.negative,
    private: isMarked(h.private),
    goalEnabled: !!goal,
    goalPeriod: goal?.period ?? 'weekly',
    goalCount: goal?.target_count ?? 1,
  }
  sheetError.value = ''
}

async function saveHabit() {
  if (!sheet.value.activityId) return
  sheetSaving.value = true; sheetError.value = ''
  const goal = sheet.value.goalEnabled ? { target_count: sheet.value.goalCount, period: sheet.value.goalPeriod } : null
  try {
    const payload = { activity_id: sheet.value.activityId }
    if (goal) payload.goal = goal
    if (sheet.value.negative) payload.negative = true
    if (sheet.value.private) payload.private = true
    if (sheet.value.id) {
      // List every field so unticked options are removed from the stored payload.
      await saveEncryptedOrQueue('/habits/', sheet.value.id, payload, ['activity_id', 'goal', 'negative', 'private'], sheet.value._raw, ks, 'habits')
    } else {
      await createOrQueue('/habits/', { encrypted_payload: await ks.encryptPayload(payload) }, 'habits')
    }
    sheet.value = null
    raw.value = await dbGetAll('habits')
    await applyDecryption()
  } catch { sheetError.value = 'Could not save.' }
  finally { sheetSaving.value = false }
}

async function removeHabit(h) {
  if (!confirm('Delete this habit?')) return
  await deleteOrQueue('/habits/', h.id, 'habits')
  sheet.value = null
  raw.value = await dbGetAll('habits')
  await applyDecryption()
}

async function logHabit(h) {
  await createOrQueue('/statuses/', { activity_ids: [h.activity_id] }, 'statuses')
}

onMounted(async () => {
  ;[raw.value, rawActivities.value, rawCategories.value] = await Promise.all([dbGetAll('habits'), dbGetAll('activities'), dbGetAll('activity_categories')])
  await applyDecryption()
  loading.value = false
})
</script>
