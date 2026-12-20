<template>
    <div class="pb-nav">
        <TopBar :title="month == null ? 'Year in Review' : 'Month in Review'" :back="true" />
        <div v-if="loading"
             class="flex flex-col items-center justify-center py-20 gap-3">
            <div class="w-8 h-8 border-4 border-stone-200 border-t-clay-500 rounded-full animate-spin"></div>
            <p class="text-sm text-stone-400">Adding up your {{ month == null ? 'year' : 'month' }}…</p>
        </div>
        <div v-else-if="!years.length"
             class="flex flex-col items-center justify-center py-16 px-6 text-center">
            <i class="ph ph-receipt text-5xl text-stone-300 mb-3"></i>
            <p class="text-stone-500 font-medium">Nothing to sum up yet</p>
            <p class="text-stone-400 text-sm mt-1">Log a few moods and come back at the end of the year.</p>
        </div>
        <div v-else class="px-4 py-4 space-y-4">
            <!-- Year picker -->
            <div v-if="years.length > 1"
                 class="bg-white rounded-2xl border border-stone-100 shadow-sm p-1 flex overflow-x-auto">
                <button type="button"
                        v-for="y in years"
                        :key="y"
                        @click="year = y"
                        class="flex-1 min-w-[4rem] text-xs py-2 rounded-xl font-medium transition-colors"
                        :class="year === y ? 'bg-clay-100 text-clay-700' : 'text-stone-400 hover:text-stone-600'">
                    {{ y }}
                </button>
            </div>
            <!-- Whole year or one month -->
            <div class="flex gap-1.5 overflow-x-auto -mx-4 px-4 pb-1"
                 aria-label="Period">
                <button type="button"
                        @click="month = null"
                        class="shrink-0 text-xs px-3 py-1.5 rounded-full border font-medium transition-colors"
                        :class="month == null ? 'border-clay-400 bg-clay-50 text-clay-700' : 'border-stone-200 bg-white text-stone-500'">
                    Whole year
                </button>
                <button type="button"
                        v-for="m in monthsWithData"
                        :key="m"
                        @click="month = m"
                        class="shrink-0 text-xs px-3 py-1.5 rounded-full border font-medium transition-colors"
                        :class="month === m ? 'border-clay-400 bg-clay-50 text-clay-700' : 'border-stone-200 bg-white text-stone-500'">
                    {{ MONTH_SHORT[m] }}
                </button>
            </div>
            <!-- Story -->
            <RouterLink v-if="month == null" :to="`/journal/history/year/${year}/story`" class="max-w-sm mx-auto flex items-center gap-3 rounded-2xl bg-gradient-to-r from-clay-600 to-amber-500 text-white p-4 shadow-sm hover:opacity-95">
            <div class="w-11 h-11 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                <i class="ph ph-play text-2xl"></i>
            </div>
            <div class="flex-1 min-w-0">
                <p class="font-semibold">Play your {{ year }} story</p>
                <p class="text-sm text-white/80">Slide by slide, including the private parts only you see</p>
            </div>
            <i class="ph ph-caret-right text-white/70"></i>
            </RouterLink>
            <!-- Card style -->
            <div class="flex gap-2 overflow-x-auto -mx-4 px-4 pb-1"
                 role="tablist"
                 aria-label="Card style">
                <button type="button"
                        v-for="c in availableCards"
                        :key="c.id"
                        role="tab"
                        :aria-selected="card === c.id"
                        @click="card = c.id"
                        class="shrink-0 flex items-center gap-1.5 text-sm px-3.5 py-2 rounded-full border font-medium transition-colors"
                        :class="card === c.id ? 'border-clay-400 bg-clay-50 text-clay-700' : 'border-stone-200 bg-white text-stone-500 hover:border-stone-300'">
                    <i :class="c.icon"></i> {{ c.label }}
                </button>
            </div>
            <div class="mx-auto max-w-sm relative touch-pan-y"
                 @pointerdown="onSwipeStart"
                 @pointerup="onSwipeEnd"
                 @pointercancel="swipeX = null">
                <figure v-if="imageUrl">
                    <img :src="imageUrl"
                         alt=""
                         draggable="false"
                         class="w-full rounded-2xl shadow-sm select-none" />
                    <figcaption class="sr-only">{{ altText }}</figcaption>
                </figure>
                <div v-else
                     class="w-full aspect-[9/16] rounded-2xl bg-stone-100 animate-pulse"></div>
                <div v-if="rendering && imageUrl"
                     class="absolute top-3 right-3 w-6 h-6 border-[3px] border-white/40 border-t-white rounded-full animate-spin">
                </div>
            </div>
            <div class="flex justify-center gap-1.5" aria-hidden="true">
                <span v-for="c in availableCards"
                      :key="c.id"
                      class="h-1.5 rounded-full transition-all"
                      :class="card === c.id ? 'w-5 bg-clay-500' : 'w-1.5 bg-stone-300'"></span>
            </div>
            <!-- Receipt options -->
            <div v-if="card === 'receipt'"
                 class="max-w-sm mx-auto bg-white rounded-2xl border border-stone-100 shadow-sm p-4 space-y-3">
                <p class="text-xs font-semibold text-stone-400 uppercase tracking-wider">Receipt</p>
                <div class="flex gap-2" role="radiogroup" aria-label="Background colour">
                    <button type="button"
                            v-for="t in RECEIPT_THEMES"
                            :key="t.id"
                            role="radio"
                            :aria-checked="receiptOpts.theme === t.id"
                            :aria-label="t.label"
                            :title="t.label"
                            @click="receiptOpts.theme = t.id"
                            class="w-9 h-9 rounded-full ring-offset-2 transition-shadow"
                            :class="receiptOpts.theme === t.id ? 'ring-2 ring-stone-700' : 'ring-1 ring-stone-200'"
                            :style="{ background: t.bg }"></button>
                </div>
                <label class="block">
                    <span class="text-xs text-stone-500">Name on the receipt (optional)</span>
                    <input v-model="receiptOpts.name"
                           maxlength="24"
                           placeholder="e.g. your first name"
                           class="mt-1 w-full text-sm border border-stone-200 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-clay-300" />
                </label>
            </div>
            <!-- Photo editor for the snapshots card -->
            <div v-if="card === 'snapshots'"
                 class="max-w-sm mx-auto bg-white rounded-2xl border border-stone-100 shadow-sm p-4 space-y-3">
                <div class="flex items-center justify-between">
                    <p class="text-xs font-semibold text-stone-400 uppercase tracking-wider">Photos</p>
                    <button type="button"
                            @click="shuffle"
                            :disabled="photoPool.length <= selectedIds.length"
                            class="text-xs font-medium text-clay-600 flex items-center gap-1 disabled:opacity-40">
                        <i class="ph ph-shuffle"></i> Shuffle
                    </button>
                </div>
                <div class="grid grid-cols-4 gap-2">
                    <button type="button"
                            v-for="(id, i) in selectedIds"
                            :key="id"
                            @click="openPicker(i)"
                            :aria-label="`Change photo ${i + 1}`"
                            class="aspect-square rounded-xl overflow-hidden bg-stone-100 relative ring-offset-2 hover:ring-2 ring-clay-300">
                        <img v-if="thumbs[id]"
                             :src="thumbs[id]"
                             alt=""
                             class="w-full h-full object-cover" />
                        <span class="absolute bottom-1 right-1 w-5 h-5 rounded-full bg-black/50 text-white flex items-center justify-center">
                            <i class="ph ph-pencil-simple text-[11px]"></i>
                        </span>
                    </button>
                    <button type="button"
                            v-if="selectedIds.length < 4 && photoPool.length > selectedIds.length"
                            @click="openPicker(selectedIds.length)"
                            aria-label="Add a photo"
                            class="aspect-square rounded-xl border-2 border-dashed border-stone-200 text-stone-400 flex items-center justify-center hover:border-stone-300">
                        <i class="ph ph-plus text-xl"></i>
                    </button>
                </div>
                <p class="text-xs text-stone-400 leading-relaxed">
                    Picked from your happiest days across the year. Private photos and photos from entries with private activities are never used.
                </p>
            </div>
            <div class="flex gap-3 max-w-sm mx-auto">
                <button type="button"
                        v-if="canShare"
                        @click="share"
                        :disabled="!imageUrl || rendering"
                        class="flex-1 flex items-center justify-center gap-2 py-3 rounded-xl bg-clay-600 text-white font-medium hover:bg-clay-700 transition-colors disabled:opacity-50">
                    <i class="ph ph-share-network text-lg"></i> Share
                </button>
                <button type="button"
                        @click="save"
                        :disabled="!imageUrl || rendering"
                        class="flex-1 flex items-center justify-center gap-2 py-3 rounded-xl font-medium transition-colors disabled:opacity-50"
                        :class="canShare ? 'bg-white border border-stone-200 text-stone-700 hover:bg-stone-50' : 'bg-clay-600 text-white hover:bg-clay-700'">
                    <i class="ph ph-download-simple text-lg"></i> Save image
                </button>
            </div>
            <p class="text-xs text-stone-400 text-center max-w-sm mx-auto">
                Private activities are never included. Images are made on this device.
            </p>
        </div>
        <!-- Photo picker -->
        <Teleport to="body">
        <div v-if="pickerSlot != null"
             class="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center"
             @click.self="pickerSlot = null">
            <div class="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl max-h-[80vh] flex flex-col"
                 role="dialog"
                 aria-modal="true"
                 aria-label="Choose a photo">
                <div class="flex items-center justify-between px-5 pt-4 pb-2">
                    <p class="font-semibold text-stone-800">
                        {{ pickerSlot < selectedIds.length ? `Photo ${pickerSlot + 1}` : 'Add a photo' }}
                    </p>
                    <button type="button"
                            aria-label="Close"
                            @click="pickerSlot = null"
                            class="w-8 h-8 rounded-full hover:bg-stone-100 flex items-center justify-center">
                        <i class="ph ph-x text-stone-500"></i>
                    </button>
                </div>
                <div class="overflow-y-auto px-5 pb-3 grid grid-cols-3 sm:grid-cols-4 gap-2">
                    <button type="button"
                            v-for="p in photoPoolNewestFirst"
                            :key="p.attachment.id"
                            v-lazy-thumb="p"
                            @click="choose(p.attachment.id)"
                            class="aspect-square rounded-xl overflow-hidden bg-stone-100 relative">
                        <img v-if="thumbs[p.attachment.id]"
                             :src="thumbs[p.attachment.id]"
                             alt=""
                             class="w-full h-full object-cover" />
                        <span class="absolute bottom-1 left-1 text-[10px] font-medium text-white bg-black/40 rounded px-1 py-0.5">
                            {{ shortDate(p.timestamp) }}
                        </span>
                        <span v-if="selectedIds.includes(p.attachment.id)"
                              class="absolute top-1 right-1 w-6 h-6 rounded-full bg-clay-600 text-white text-xs font-bold flex items-center justify-center ring-2 ring-white">
                            {{ selectedIds.indexOf(p.attachment.id) + 1 }}
                        </span>
                    </button>
                </div>
                <div v-if="pickerSlot < selectedIds.length && selectedIds.length > 1"
                     class="px-5 py-3 border-t border-stone-100">
                    <button type="button"
                            @click="removeSlot"
                            class="w-full py-2.5 rounded-xl text-sm font-medium text-rose-600 hover:bg-rose-50 flex items-center justify-center gap-2">
                        <i class="ph ph-trash"></i> Remove this photo
                    </button>
                </div>
            </div>
        </div>
        </Teleport>
        <BottomNav />
    </div>
</template>
<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import TopBar from '@/components/TopBar.vue'
import BottomNav from '@/components/BottomNav.vue'
import { useKeystoreStore } from '@/stores/keystore'
import { useSyncStore } from '@/stores/sync'
import { dbGetAll } from '@/lib/db'
import { decryptActivities } from '@/lib/privacy'
import { attachmentMeta, attachmentBlob } from '@/lib/attachments'
import { needsTypeRepair, repairAttachmentType } from '@/lib/mediaType'
import { getThemes } from '@/api/dreams'
import { availableYears, yearSummary, monthSummary, pickPhotos } from '@/history/yearReview'
import { moodLift, habitStats, dreamStats, thenVsNow } from '@/history/insights'
import { ensureCardFonts, cardToBlob, loadBitmap } from '@/history/cards/common'
import { drawReceiptCard, RECEIPT_THEMES } from '@/history/cards/receipt'
import { drawSnapshotsCard } from '@/history/cards/snapshots'
import { drawRingsCard } from '@/history/cards/rings'
import { drawLiftCard } from '@/history/cards/lift'
import { drawHabitsCard } from '@/history/cards/habits'
import { drawDreamsCard } from '@/history/cards/dreams'
import { drawShiftCard } from '@/history/cards/shift'
import { drawCompareCard } from '@/history/cards/compare'

const CARDS = [
  { id: 'receipt', label: 'Receipt', icon: 'ph ph-receipt' },
  { id: 'snapshots', label: 'Snapshots', icon: 'ph ph-images-square' },
  { id: 'rings', label: 'Rings', icon: 'ph ph-sun-horizon' },
  { id: 'lift', label: 'Boosters', icon: 'ph ph-arrow-fat-up' },
  { id: 'habits', label: 'Habits', icon: 'ph ph-check-circle' },
  { id: 'dreams', label: 'Dreams', icon: 'ph ph-moon-stars' },
  { id: 'shift', label: 'Then vs now', icon: 'ph ph-arrows-left-right', yearOnly: true },
  { id: 'compare', label: 'Year vs year', icon: 'ph ph-scales', yearOnly: true },
]
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const RECEIPT_OPTS_KEY = 'moodyduck:yearReview:receipt'
// Formats browsers cannot reliably draw onto a canvas
const UNDRAWABLE = new Set(['image/heic', 'image/heif', 'image/svg+xml'])

const ks = useKeystoreStore()
const syncStore = useSyncStore()
const route = useRoute()
const router = useRouter()

const loading = ref(true)
const statuses = ref([])
const dreams = ref([])
const moods = ref([])
const activityMap = ref({})
const habits = ref([])
const dreamThemes = ref([])
const year = ref(Number(route.params.year) || new Date().getFullYear())
// 0-based month, or null for the whole year
const month = ref(route.params.month ? Number(route.params.month) - 1 : null)
const receiptOpts = ref(loadReceiptOpts())
const card = ref(CARDS.some(c => c.id === route.query.card) ? route.query.card : 'receipt')
const imageUrl = ref(null)
const rendering = ref(false)
let imageBlob = null
let renderToken = 0

// Photos
const photoPool = ref([])          // usable, non-private images of the year, oldest first
const poolReady = ref(false)
const selectedIds = ref([])        // attachment ids on the snapshots card
const thumbs = ref({})             // attachment id -> object URL
const pickerSlot = ref(null)
const bitmaps = new Map()          // attachment id -> decoded image
const objectUrls = []

const years = computed(() => availableYears(statuses.value, dreams.value))
const baseArgs = computed(() => ({ statuses: statuses.value, dreams: dreams.value, moods: moods.value, activityMap: activityMap.value }))
const summary = computed(() => {
  if (!years.value.length) return null
  return month.value == null
    ? yearSummary({ ...baseArgs.value, year: year.value })
    : monthSummary({ ...baseArgs.value, year: year.value, month: month.value })
})
const monthsWithData = computed(() => {
  const set = new Set()
  for (const st of statuses.value) {
    const d = new Date(st.timestamp)
    if (d.getFullYear() === year.value) set.add(d.getMonth())
  }
  return [...set].sort((a, b) => a - b)
})
const period = computed(() => ({ year: year.value, month: month.value }))
const liftData = computed(() => (summary.value ? moodLift({ ...baseArgs.value, ...period.value, minDays: month.value == null ? 8 : 4 }) : null))
const habitData = computed(() => (summary.value ? habitStats({ ...baseArgs.value, habits: habits.value, ...period.value }) : []))
const dreamData = computed(() => (summary.value ? dreamStats({ ...baseArgs.value, themes: dreamThemes.value, ...period.value }) : null))
const shiftData = computed(() => (summary.value && month.value == null ? thenVsNow({ ...baseArgs.value, year: year.value }) : null))
// Last year up to the same day, so a year in progress is compared fairly
const prevSummary = computed(() => {
  const s = summary.value
  if (!s || month.value != null || !years.value.includes(year.value - 1)) return null
  const now = s.isCurrent ? new Date(year.value - 1, s.end.getMonth(), s.end.getDate()) : new Date(year.value, 0, 1)
  const prev = yearSummary({ ...baseArgs.value, year: year.value - 1, now })
  return prev.daysLogged ? prev : null
})
const availableCards = computed(() => CARDS.filter(c => {
  if (c.yearOnly && month.value != null) return false
  switch (c.id) {
    case 'snapshots': return photoPool.value.length > 0
    case 'lift': return !!liftData.value?.lifts.length
    case 'habits': return habitData.value.length > 0
    case 'dreams': return !!dreamData.value
    case 'shift': return !!shiftData.value && !!(shiftData.value.pickedUp || shiftData.value.faded || shiftData.value.moodChange != null)
    case 'compare': return !!prevSummary.value
    default: return true
  }
}))
const photoPoolNewestFirst = computed(() => [...photoPool.value].reverse())

const canShare = typeof navigator !== 'undefined' && !!navigator.canShare
  && navigator.canShare({ files: [new File([''], 'x.png', { type: 'image/png' })] })

const altText = computed(() => {
  const s = summary.value
  if (!s) return ''
  const acts = s.topActivities.map(a => `${a.name} ×${a.count}`).join(', ')
  const base = `${s.label} in review: ${s.daysLogged} days logged, longest streak ${s.longestStreak} days.`
    + (s.overallMood ? ` Overall mood: ${s.overallMood.name}.` : '')
  if (card.value === 'lift') {
    return `${s.label}: activities that went together with better days. `
      + liftData.value.lifts.map(l => `${l.name} +${l.delta.toFixed(1)}`).join(', ') + '.'
  }
  if (card.value === 'habits') {
    return `Habits in ${s.label}: ` + habitData.value.slice(0, 6).map(h => `${h.name} ${Math.round(h.rate * 100)}%`).join(', ') + '.'
  }
  if (card.value === 'dreams') {
    const d = dreamData.value
    return `Dreams in ${s.label}: ${d.count} remembered, ${d.lucid} lucid.` + (d.topThemes.length ? ` Themes: ${d.topThemes.map(t => t.name).join(', ')}.` : '')
  }
  if (card.value === 'shift') {
    const t = shiftData.value
    return `${s.year}, then vs now: ${t.then.label} mostly ${t.then.mood?.name ?? '—'}, ${t.now.label} mostly ${t.now.mood?.name ?? '—'}.`
      + (t.pickedUp ? ` Picked up ${t.pickedUp.name}.` : '') + (t.faded ? ` Let go of ${t.faded.name}.` : '')
  }
  if (card.value === 'compare') {
    const p = prevSummary.value
    return `${p.year} vs ${s.year}: days logged ${p.daysLogged} → ${s.daysLogged}, entries ${p.entries} → ${s.entries}, longest streak ${p.longestStreak} → ${s.longestStreak}.`
  }
  if (card.value === 'rings') {
    const mix = s.moodBreakdown.map(b => `${b.mood.name} ${b.count}`).join(', ')
    return `${base} Each day of the year drawn as a spoke coloured by mood. Mood mix: ${mix}.`
  }
  if (card.value === 'snapshots') return `${base} A collage of ${selectedIds.value.length} photos from the year.`
  return base + (acts ? ` Top activities: ${acts}.` : '')
})

function shortDate(ts) {
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

function loadReceiptOpts() {
  try {
    return { theme: 'clay', name: '', ...JSON.parse(localStorage.getItem(RECEIPT_OPTS_KEY) || '{}') }
  } catch {
    return { theme: 'clay', name: '' }
  }
}

function periodPath(y = year.value, m = month.value) {
  return m == null ? `/journal/history/year/${y}` : `/journal/history/month/${y}/${m + 1}`
}

function filename() {
  const p = month.value == null ? year.value : `${year.value}-${String(month.value + 1).padStart(2, '0')}`
  return `moodyduck-${p}-${card.value}.png`
}

// Photos

function storageKey(y) {
  return `moodyduck:yearReview:photos:${y}${month.value == null ? '' : '-' + (month.value + 1)}`
}

async function buildPhotoPool(s) {
  const usable = []
  for (const c of s.photoCandidates) {
    try {
      let meta = await attachmentMeta(ks.dataKey, c.attachment)
      if (needsTypeRepair(c.attachment.encrypted_payload)) {
        // Legacy attachment with a generic type: download it to learn (MD-49)
        await attachmentBlob(ks.dataKey, c.attachment)
        meta = await attachmentMeta(ks.dataKey, c.attachment)
        repairAttachmentType(c.kind, c.attachment, meta.mime, ks.dataKey)
      }
      if (meta.private || !meta.mime?.startsWith('image/') || UNDRAWABLE.has(meta.mime)) continue
      usable.push(c)
    } catch (e) {
      console.warn('[year review] attachment meta failed', c.attachment.id, e)
    }
  }
  usable.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp))
  return usable
}

function restoreSelection(pool, y) {
  const ids = new Set(pool.map(p => p.attachment.id))
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey(y)) || 'null')
    if (Array.isArray(saved)) {
      const kept = saved.filter(id => ids.has(id)).slice(0, 4)
      if (kept.length) return kept
    }
  } catch { /* ignore */ }
  return pickPhotos(pool, 4).map(p => p.attachment.id)
}

function persistSelection() {
  try { localStorage.setItem(storageKey(year.value), JSON.stringify(selectedIds.value)) } catch { /* ignore */ }
}

function photoById(id) {
  return photoPool.value.find(p => p.attachment.id === id)
}

async function ensureThumb(p) {
  const id = p.attachment.id
  if (thumbs.value[id] !== undefined) return
  thumbs.value = { ...thumbs.value, [id]: null }
  try {
    const blob = await attachmentBlob(ks.dataKey, p.attachment)
    const url = URL.createObjectURL(blob)
    objectUrls.push(url)
    thumbs.value = { ...thumbs.value, [id]: url }
  } catch (e) {
    console.warn('[year review] photo load failed', id, e)
  }
}

async function bitmapFor(p) {
  const id = p.attachment.id
  if (!bitmaps.has(id)) {
    bitmaps.set(id, attachmentBlob(ks.dataKey, p.attachment).then(loadBitmap).catch(e => {
      bitmaps.delete(id)
      throw e
    }))
  }
  return bitmaps.get(id)
}

function shuffle() {
  const pool = photoPool.value
  const n = Math.min(4, Math.max(selectedIds.value.length, 1), pool.length)
  const picks = []
  for (let i = 0; i < n; i++) {
    const slice = pool.slice(Math.floor(i * pool.length / n), Math.floor((i + 1) * pool.length / n))
    const options = slice.filter(p => !selectedIds.value.includes(p.attachment.id))
    const from = options.length ? options : slice
    picks.push(from[Math.floor(Math.random() * from.length)].attachment.id)
  }
  selectedIds.value = picks
}

function openPicker(slot) {
  pickerSlot.value = slot
}

function choose(id) {
  const slot = pickerSlot.value
  const ids = [...selectedIds.value]
  const existing = ids.indexOf(id)
  if (slot >= ids.length) {
    if (existing === -1) ids.push(id)
  } else if (existing !== -1) {
    // Already on the card: swap places
    ;[ids[existing], ids[slot]] = [ids[slot], ids[existing]]
  } else {
    ids[slot] = id
  }
  selectedIds.value = ids
  pickerSlot.value = null
}

function removeSlot() {
  selectedIds.value = selectedIds.value.filter((_, i) => i !== pickerSlot.value)
  pickerSlot.value = null
}

// Decrypt picker thumbnails only once they scroll into view
const lazyObserver = typeof IntersectionObserver !== 'undefined'
  ? new IntersectionObserver(entries => {
    for (const e of entries) {
      if (!e.isIntersecting) continue
      lazyObserver.unobserve(e.target)
      if (e.target._photo) ensureThumb(e.target._photo)
    }
  }, { rootMargin: '200px' })
  : null
const vLazyThumb = {
  mounted(el, { value }) {
    el._photo = value
    if (lazyObserver) lazyObserver.observe(el)
    else ensureThumb(value)
  },
  unmounted(el) { lazyObserver?.unobserve(el) },
}

// Rendering

async function render() {
  const s = summary.value
  if (!s) return
  const token = ++renderToken
  rendering.value = true
  try {
    await ensureCardFonts()
    const canvas = document.createElement('canvas')
    if (card.value === 'snapshots') {
      const chosen = selectedIds.value.map(photoById).filter(Boolean)
      const photos = (await Promise.allSettled(chosen.map(async p => ({ image: await bitmapFor(p), timestamp: p.timestamp }))))
        .filter(r => r.status === 'fulfilled')
        .map(r => r.value)
      if (token !== renderToken) return
      drawSnapshotsCard(canvas, s, photos, photoPool.value.length)
    } else if (card.value === 'rings') {
      drawRingsCard(canvas, s)
    } else if (card.value === 'lift' && liftData.value?.lifts.length) {
      drawLiftCard(canvas, s, liftData.value)
    } else if (card.value === 'habits' && habitData.value.length) {
      drawHabitsCard(canvas, s, habitData.value)
    } else if (card.value === 'dreams' && dreamData.value) {
      drawDreamsCard(canvas, s, dreamData.value)
    } else if (card.value === 'shift' && shiftData.value) {
      drawShiftCard(canvas, s, shiftData.value)
    } else if (card.value === 'compare' && prevSummary.value) {
      drawCompareCard(canvas, prevSummary.value, s)
    } else {
      drawReceiptCard(canvas, s, receiptOpts.value)
    }
    const blob = await cardToBlob(canvas)
    if (token !== renderToken) return
    if (imageUrl.value) URL.revokeObjectURL(imageUrl.value)
    imageBlob = blob
    imageUrl.value = URL.createObjectURL(blob)
  } catch (e) {
    console.error('[year review] render failed', e)
  } finally {
    if (token === renderToken) rendering.value = false
  }
}

async function share() {
  if (!imageBlob) return
  try {
    await navigator.share({
      files: [new File([imageBlob], filename(), { type: 'image/png' })],
      title: `My ${year.value} in review`,
    })
  } catch (e) {
    if (e?.name !== 'AbortError') save()
  }
}

function save() {
  if (!imageUrl.value) return
  const a = document.createElement('a')
  a.href = imageUrl.value
  a.download = filename()
  document.body.appendChild(a)
  a.click()
  a.remove()
}

// Swipe left/right on the card to switch style
const swipeX = ref(null)
function onSwipeStart(e) { swipeX.value = e.clientX }
function onSwipeEnd(e) {
  if (swipeX.value == null) return
  const dx = e.clientX - swipeX.value
  swipeX.value = null
  if (Math.abs(dx) < 50) return
  const list = availableCards.value
  const i = list.findIndex(c => c.id === card.value)
  const next = list[(i + (dx < 0 ? 1 : -1) + list.length) % list.length]
  if (next) card.value = next.id
}

// Data

async function load() {
  if (!ks.dataKey) return
  loading.value = true
  try {
    const [rawSt, rawMo, rawAc, rawCat, rawDr, rawHab] = await Promise.all([
      dbGetAll('statuses'), dbGetAll('moods'), dbGetAll('activities'),
      dbGetAll('activity_categories'), dbGetAll('dreams'), dbGetAll('habits'),
    ])
    const [st, mo, acts, dr, hab] = await Promise.all([
      ks.decryptAll(rawSt), ks.decryptAll(rawMo), decryptActivities(ks, rawAc, rawCat), ks.decryptAll(rawDr), ks.decryptAll(rawHab),
    ])
    statuses.value = st
    moods.value = mo
    activityMap.value = Object.fromEntries(acts.map(a => [a.id, a]))
    dreams.value = dr
    habits.value = hab
    // Theme names live on the server in plaintext; the dreams card works without them
    getThemes().then(t => { dreamThemes.value = t ?? [] }).catch(() => {})
    if (years.value.length && !years.value.includes(year.value)) year.value = years.value[0]
  } finally {
    loading.value = false
  }
}

watch(summary, async s => {
  if (!s) return
  const y = s.year
  poolReady.value = false
  const pool = await buildPhotoPool(s)
  if (summary.value !== s) return
  photoPool.value = pool
  poolReady.value = true
  const ids = restoreSelection(pool, y)
  if (ids.join() !== selectedIds.value.join()) selectedIds.value = ids
  if (!pool.length && card.value === 'snapshots') card.value = 'receipt'
  render()
})
watch(selectedIds, (ids, old) => {
  persistSelection()
  for (const id of ids) {
    const p = photoById(id)
    if (p) ensureThumb(p)
  }
  // A year switch re-renders from the summary watcher; only user edits here
  if (card.value === 'snapshots' && old?.length) render()
})
watch(card, c => {
  router.replace({ path: periodPath(), query: c === 'receipt' ? {} : { card: c } })
  render()
})
watch([year, month], ([y, m]) => {
  router.replace({ path: periodPath(y, m), query: route.query })
})
// Fall back to the receipt when the chosen card has nothing to show
watch([availableCards, poolReady], ([list, ready]) => {
  if (ready && !loading.value && !list.some(c => c.id === card.value)) card.value = 'receipt'
})
watch([liftData, habitData, dreamData, shiftData, prevSummary, dreamThemes], () => {
  if (!['receipt', 'snapshots', 'rings'].includes(card.value)) render()
})
watch(receiptOpts, o => {
  try { localStorage.setItem(RECEIPT_OPTS_KEY, JSON.stringify(o)) } catch { /* ignore */ }
  if (card.value === 'receipt') render()
}, { deep: true })
watch(() => ks.dataKey, k => { if (k) load() })
watch(() => syncStore.revision, () => { if (ks.dataKey) load() })
onMounted(() => { if (ks.dataKey) load() })
onUnmounted(() => {
  renderToken++
  lazyObserver?.disconnect()
  if (imageUrl.value) URL.revokeObjectURL(imageUrl.value)
  for (const url of objectUrls) URL.revokeObjectURL(url)
  for (const b of bitmaps.values()) b.then(img => img.close?.()).catch(() => {})
})
</script>
