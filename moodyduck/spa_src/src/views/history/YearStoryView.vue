<template>
    <div class="fixed inset-0 z-50 text-white overflow-hidden select-none story"
         :style="{ background: current?.bg ?? '#1e3829' }"
         role="region"
         :aria-label="`Your ${year} story`">
        <!-- Progress -->
        <div class="absolute top-0 inset-x-0 z-20 px-3 flex gap-1 safe-progress">
            <div v-for="(s, i) in slides"
                 :key="s.id"
                 class="h-1 flex-1 rounded-full bg-white/25 overflow-hidden">
                <div class="h-full bg-white"
                     :style="{ width: i < index ? '100%' : i > index ? '0%' : `${progress * 100}%` }"></div>
            </div>
        </div>
        <div class="absolute inset-x-0 z-20 px-3 flex items-center justify-between safe-controls">
            <button type="button"
                    v-if="hasPrivate"
                    @click.stop="showPrivate = !showPrivate"
                    class="flex items-center gap-1.5 text-xs font-medium bg-black/25 hover:bg-black/35 rounded-full px-3 py-1.5">
                <i :class="showPrivate ? 'ph ph-eye' : 'ph ph-eye-slash'"></i>
                {{ showPrivate ? 'Private slides on' : 'Private slides off' }}
            </button>
            <span v-else></span>
            <div class="flex items-center gap-2">
                <button type="button"
                        v-if="!reducedMotion && !current?.interactive"
                        @click.stop="paused = !paused"
                        :aria-label="paused ? 'Play' : 'Pause'"
                        class="w-9 h-9 rounded-full bg-black/25 hover:bg-black/35 flex items-center justify-center">
                    <i :class="paused ? 'ph ph-play' : 'ph ph-pause'"></i>
                </button>
                <button type="button"
                        @click.stop="close"
                        aria-label="Close story"
                        class="w-9 h-9 rounded-full bg-black/25 hover:bg-black/35 flex items-center justify-center">
                    <i class="ph ph-x text-lg"></i>
                </button>
            </div>
        </div>
        <div v-if="loading"
             class="h-full flex flex-col items-center justify-center gap-3">
            <div class="w-9 h-9 border-4 border-white/25 border-t-white rounded-full animate-spin"></div>
            <p class="text-sm text-white/70">Gathering your year…</p>
        </div>
        <!-- Tap zones (below the content so buttons and inputs stay usable) -->
        <template v-else>
            <div class="absolute inset-y-0 left-0 w-1/3 z-0"
                 aria-hidden="true"
                 @click="prev"
                 @pointerdown="holdStart"
                 @pointerup="holdEnd"
                 @pointercancel="holdEnd"></div>
            <div class="absolute inset-y-0 right-0 w-2/3 z-0"
                 aria-hidden="true"
                 @click="next"
                 @pointerdown="holdStart"
                 @pointerup="holdEnd"
                 @pointercancel="holdEnd"></div>
            <Transition name="slide" mode="out-in">
            <section :key="current.id"
                     class="relative z-10 h-full flex flex-col justify-center px-7 pointer-events-none max-w-md mx-auto safe-section"
                     aria-live="polite">
                <p v-if="current.private"
                   class="reveal absolute left-7 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-white/70 safe-badge">
                    <i class="ph ph-lock-simple"></i> Only on this device, never in a shared image
                </p>
                <!-- Letter from last year -->
                <template v-if="current.id === 'letter-in'">
                    <i class="reveal ph ph-envelope-open text-5xl text-amber-200"></i>
                    <p class="reveal text-sm uppercase tracking-widest text-white/70 mt-4 d-1">A letter from you</p>
                    <p class="reveal text-white/60 text-sm d-1">written {{ fmtLong(letterIn.written_at) }}</p>
                    <div class="reveal mt-5 bg-white/10 rounded-2xl p-5 max-h-[55vh] overflow-y-auto pointer-events-auto d-2">
                        <p class="font-serif text-lg leading-relaxed whitespace-pre-wrap">{{ letterIn.text }}</p>
                    </div>
                </template>
                <!-- Intro -->
                <template v-else-if="current.id === 'intro'">
                    <div class="reveal w-24 h-24 rounded-full bg-amber-400 flex items-center justify-center shadow-lg">
                        <DuckIcon bg="#f5b83d" class="w-16 h-16 text-stone-900" />
                    </div>
                    <p class="reveal mt-8 text-lg text-white/80 d-1">Your year in moods, moments and little habits</p>
                    <p class="reveal text-8xl font-extrabold tracking-tight mt-2 d-2">{{ year }}</p>
                    <p class="reveal mt-6 text-white/70 d-3">Tap to begin <i class="ph ph-hand-tap"></i></p>
                </template>
                <!-- Days -->
                <template v-else-if="current.id === 'days'">
                    <p class="reveal text-xl text-white/80">You showed up on</p>
                    <p class="reveal text-8xl font-extrabold mt-2 d-1">{{ s.daysLogged }}</p>
                    <p class="reveal text-xl text-white/80 d-1">of {{ s.daysInRange }} days</p>
                    <div class="reveal mt-10 grid grid-cols-2 gap-3 d-2">
                        <div class="bg-white/10 rounded-2xl p-4">
                            <i class="ph ph-flame text-2xl text-amber-300"></i>
                            <p class="text-3xl font-bold mt-1">{{ s.longestStreak }}</p>
                            <p class="text-sm text-white/70">day streak, your longest</p>
                        </div>
                        <div class="bg-white/10 rounded-2xl p-4">
                            <i class="ph ph-notebook text-2xl text-amber-300"></i>
                            <p class="text-3xl font-bold mt-1">{{ s.entries.toLocaleString() }}</p>
                            <p class="text-sm text-white/70">entries{{ s.words ? `, ${s.words.toLocaleString()} words` : '' }}</p>
                        </div>
                    </div>
                </template>
                <!-- Top activities -->
                <template v-else-if="current.id === 'top'">
                    <p class="reveal text-xl text-white/80">What filled your days</p>
                    <div class="reveal mt-6 flex items-center gap-4 d-1">
                        <div class="w-20 h-20 rounded-3xl bg-white/15 flex items-center justify-center shrink-0">
                            <i :class="s.topActivities[0].icon" class="text-5xl"></i>
                        </div>
                        <div class="min-w-0">
                            <p class="text-4xl font-extrabold truncate">{{ s.topActivities[0].name }}</p>
                            <p class="text-white/70">{{ s.topActivities[0].count }} days</p>
                        </div>
                    </div>
                    <ol class="mt-8 space-y-3">
                        <li v-for="(a, i) in s.topActivities.slice(1)"
                            :key="a.id"
                            class="reveal flex items-center gap-3"
                            :style="{ '--d': i + 2 }">
                            <span class="w-6 text-white/50 font-semibold">{{ i + 2 }}</span>
                            <i :class="a.icon" class="text-2xl"></i>
                            <span class="flex-1 truncate text-lg">{{ a.name }}</span>
                            <span class="text-white/70">×{{ a.count }}</span>
                        </li>
                    </ol>
                </template>
                <!-- Mood -->
                <template v-else-if="current.id === 'mood'">
                    <p class="reveal text-xl text-white/80">Most of the time, you felt</p>
                    <div class="reveal flex items-center gap-4 mt-4 d-1">
                        <i :class="s.overallMood.icon || 'ph ph-smiley'"
                           class="text-7xl"
                           :style="{ color: s.overallMood.color || '#fff' }"></i>
                        <p class="text-6xl font-extrabold">{{ s.overallMood.name }}</p>
                    </div>
                    <div class="mt-10 space-y-3">
                        <div v-for="(b, i) in s.moodBreakdown"
                             :key="b.mood.id"
                             class="reveal"
                             :style="{ '--d': i + 2 }">
                            <div class="flex justify-between text-sm mb-1">
                                <span>{{ b.mood.name }}</span>
                                <span class="text-white/70">{{ pct(b.count, moodTotal) }}%</span>
                            </div>
                            <div class="h-3 rounded-full bg-white/10 overflow-hidden">
                                <div class="h-full rounded-full grow-bar"
                                     :style="{ width: `${pct(b.count, moodTotal)}%`, background: b.mood.color || '#fff' }">
                                </div>
                            </div>
                        </div>
                    </div>
                </template>
                <!-- Mood boosters -->
                <template v-else-if="current.id === 'lift'">
                    <p class="reveal text-3xl font-extrabold">Your mood boosters</p>
                    <p class="reveal text-white/70 mt-1 d-1">On days with these, your mood was higher</p>
                    <ul class="mt-6 space-y-3">
                        <li v-for="(l, i) in lift.lifts"
                            :key="l.id"
                            class="reveal flex items-center gap-3 bg-white/10 rounded-2xl px-4 py-3"
                            :style="{ '--d': i + 2 }">
                            <i :class="l.icon" class="text-2xl"></i>
                            <span class="flex-1 truncate">{{ l.name }}</span>
                            <span class="font-bold text-emerald-300">+{{ l.delta.toFixed(1) }}</span>
                        </li>
                    </ul>
                    <template v-if="lift.dips.length">
                        <p class="reveal text-white/70 mt-6 text-sm"
                           :style="{ '--d': lift.lifts.length + 2 }">Tougher days more often came with</p>
                        <p class="reveal mt-1" :style="{ '--d': lift.lifts.length + 2 }">
                            <span v-for="(d, i) in lift.dips"
                                  :key="d.id">{{ i ? ', ' : '' }}<i :class="d.icon"></i> {{ d.name }}</span>
                        </p>
                    </template>
                    <p class="reveal text-xs text-white/50 mt-6"
                       :style="{ '--d': lift.lifts.length + 3 }">
                        Compares days with and without each activity. It shows what goes together with your mood, not what causes it.
                    </p>
                </template>
                <!-- Then vs now -->
                <template v-else-if="current.id === 'shift'">
                    <p class="reveal text-3xl font-extrabold">Then vs now</p>
                    <div class="reveal grid grid-cols-2 gap-3 mt-6 d-1">
                        <div v-for="side in [shift.then, shift.now]"
                             :key="side.label"
                             class="bg-white/10 rounded-2xl p-4 text-center">
                            <p class="text-xs uppercase tracking-wider text-white/60">{{ side.label }}</p>
                            <i :class="side.mood?.icon || 'ph ph-smiley'"
                               class="text-5xl mt-2 block"
                               :style="{ color: side.mood?.color || '#fff' }"></i>
                            <p class="font-bold text-lg mt-1">{{ side.mood?.name ?? '—' }}</p>
                            <p class="text-xs text-white/60">{{ side.daysLogged }} of {{ side.span }} days</p>
                        </div>
                    </div>
                    <p v-if="shift.pickedUp" class="reveal mt-6 text-lg d-2">
                        You picked up <i :class="shift.pickedUp.icon"></i> <b>{{ shift.pickedUp.name }}</b>
                        <span class="text-white/60">({{ shift.pickedUp.then }} → {{ shift.pickedUp.now }}×)</span>
                    </p>
                    <p v-if="shift.faded" class="reveal mt-3 text-lg d-3">
                        and let go of <i :class="shift.faded.icon"></i> <b>{{ shift.faded.name }}</b>
                        <span class="text-white/60">({{ shift.faded.then }} → {{ shift.faded.now }}×)</span>
                    </p>
                </template>
                <!-- Habits -->
                <template v-else-if="current.id === 'habits'">
                    <p class="reveal text-3xl font-extrabold">Little by little</p>
                    <ul class="mt-6 space-y-4">
                        <li v-for="(h, i) in habitData.slice(0, 6)"
                            :key="h.id"
                            class="reveal"
                            :style="{ '--d': i + 1 }">
                            <div class="flex items-center gap-2 mb-1">
                                <i :class="h.icon"></i>
                                <span class="flex-1 truncate">{{ h.name }}</span>
                                <span class="text-sm text-white/70">
                                    {{ h.negative ? `${h.cleanDays} clean days` : `${h.days} days` }}
                                </span>
                            </div>
                            <div class="h-2.5 rounded-full bg-white/10 overflow-hidden">
                                <div class="h-full rounded-full grow-bar"
                                     :class="h.negative ? 'bg-orange-300' : 'bg-emerald-300'"
                                     :style="{ width: `${Math.round(h.rate * 100)}%` }"></div>
                            </div>
                        </li>
                    </ul>
                </template>
                <!-- Dreams -->
                <template v-else-if="current.id === 'dreams'">
                    <i class="reveal ph ph-moon-stars text-5xl text-amber-200"></i>
                    <p class="reveal text-7xl font-extrabold mt-4 d-1">{{ dreamData.count }}</p>
                    <p class="reveal text-xl text-white/80 d-1">dreams remembered{{ dreamData.lucid ? `, ${dreamData.lucid} of them lucid` : '' }}</p>
                    <div v-if="dreamData.topThemes.length"
                         class="reveal flex flex-wrap gap-2 mt-6 d-2">
                        <span v-for="t in dreamData.topThemes"
                              :key="t.name"
                              class="bg-white/10 rounded-full px-3 py-1.5 text-sm">
                            <i :class="t.icon"></i> {{ t.name }} ×{{ t.count }}
                        </span>
                    </div>
                    <p v-if="dreamData.moodGap != null && Math.abs(dreamData.moodGap) >= 0.3"
                       class="reveal mt-6 text-white/80 d-3">
                        Your nights felt {{ dreamData.moodGap > 0 ? 'lighter' : 'heavier' }} than your days.
                    </p>
                </template>
                <!-- Personal bests -->
                <template v-else-if="current.id === 'bests'">
                    <p class="reveal text-3xl font-extrabold">Personal bests</p>
                    <ul class="mt-6 space-y-3">
                        <li v-for="(b, i) in bests"
                            :key="b.title"
                            class="reveal flex items-center gap-3 bg-white/10 rounded-2xl px-4 py-3"
                            :style="{ '--d': i + 1 }">
                            <i :class="b.icon" class="text-3xl text-amber-300"></i>
                            <div class="min-w-0">
                                <p class="font-bold">{{ b.title }}</p>
                                <p class="text-sm text-white/70 truncate">{{ b.detail }}</p>
                            </div>
                        </li>
                    </ul>
                </template>
                <!-- Year vs year -->
                <template v-else-if="current.id === 'compare'">
                    <p class="reveal text-3xl font-extrabold">{{ prevYear.year }} → {{ year }}</p>
                    <p v-if="s.isCurrent" class="reveal text-sm text-white/60 d-1">Both up to {{ fmtShort(s.end) }}</p>
                    <dl class="mt-6 space-y-3">
                        <div v-for="(r, i) in compareRows"
                             :key="r.label"
                             class="reveal flex items-center justify-between border-b border-white/10 pb-2"
                             :style="{ '--d': i + 1 }">
                            <dt class="text-white/70">{{ r.label }}</dt>
                            <dd class="flex items-center gap-2">
                                <span class="text-white/50">{{ r.a }}</span>
                                <i class="ph ph-arrow-right text-white/40"></i>
                                <span class="font-bold">{{ r.b }}</span>
                                <i v-if="r.dir"
                                   :class="r.dir > 0 ? 'ph ph-trend-up text-emerald-300' : 'ph ph-trend-down text-orange-300'"></i>
                            </dd>
                        </div>
                    </dl>
                </template>
                <!-- Words -->
                <template v-else-if="current.id === 'words'">
                    <p class="reveal text-3xl font-extrabold">Your year in words</p>
                    <div class="reveal mt-6 flex flex-wrap items-baseline gap-x-3 gap-y-1 d-1">
                        <span v-for="(w, i) in words"
                              :key="w.word"
                              :style="{ fontSize: `${wordSize(w.count)}px`, color: WORD_COLORS[i % WORD_COLORS.length], fontWeight: i < 5 ? 800 : 600 }">{{ w.word }}</span>
                    </div>
                </template>
                <!-- People -->
                <template v-else-if="current.id === 'people'">
                    <p class="reveal text-3xl font-extrabold">The people in your pages</p>
                    <ul class="mt-6 space-y-3">
                        <li v-for="(p, i) in people"
                            :key="p.id"
                            class="reveal flex items-center gap-3"
                            :style="{ '--d': i + 1 }">
                            <span class="w-11 h-11 rounded-full bg-white/15 flex items-center justify-center font-bold text-lg">{{ p.name.charAt(0).toUpperCase() }}</span>
                            <span class="flex-1 truncate text-lg">{{ p.name }}</span>
                            <span class="text-white/70">{{ p.entries }} {{ p.entries === 1 ? 'entry' : 'entries' }}</span>
                        </li>
                    </ul>
                </template>
                <!-- CBT -->
                <template v-else-if="current.id === 'cbt'">
                    <i class="reveal ph ph-brain text-5xl text-violet-200"></i>
                    <p class="reveal text-3xl font-extrabold mt-4 d-1">You did the hard work, too</p>
                    <p class="reveal text-xl text-white/80 mt-3 d-2">
                        {{ cbt.total }} thought {{ cbt.total === 1 ? 'record' : 'records' }} worked through{{ cbt.complete ? `, ${cbt.complete} carried all the way to a new perspective` : '' }}.
                    </p>
                    <p class="reveal text-white/60 mt-6 d-3">Untangling a thought takes courage. That counts.</p>
                </template>
                <!-- Health -->
                <template v-else-if="current.id === 'health'">
                    <p class="reveal text-3xl font-extrabold">Body check</p>
                    <ul class="mt-6 space-y-4">
                        <li v-for="(h, i) in health.slice(0, 4)"
                            :key="h.name"
                            class="reveal bg-white/10 rounded-2xl p-4"
                            :style="{ '--d': i + 1 }">
                            <div class="flex items-baseline justify-between">
                                <span class="font-semibold truncate">{{ h.name }}</span>
                                <span class="text-sm text-white/70">{{ h.count }} readings</span>
                            </div>
                            <svg viewBox="0 0 200 40"
                                 class="w-full h-10 mt-2"
                                 preserveAspectRatio="none"
                                 aria-hidden="true">
                                <polyline :points="sparkline(h)" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke" class="text-amber-200" />
                            </svg>
                            <p class="text-sm text-white/80 mt-1">
                                {{ fmtVal(h.first) }} → <b>{{ fmtVal(h.last) }}</b> {{ h.unit }}
                                <span class="text-white/50">· range {{ fmtVal(h.min) }}–{{ fmtVal(h.max) }}</span>
                            </p>
                        </li>
                    </ul>
                </template>
                <!-- GPS -->
                <template v-else-if="current.id === 'gps'">
                    <p class="reveal text-xl text-white/80">You covered about</p>
                    <p class="reveal text-7xl font-extrabold mt-1 d-1">{{ Math.round(gps.km).toLocaleString() }} km</p>
                    <p class="reveal text-white/70 d-1">on {{ gps.days }} days with location tracking</p>
                    <svg v-if="gpsPaths.length"
                         viewBox="0 0 300 300"
                         class="reveal w-full max-w-xs mx-auto mt-6 aspect-square d-2"
                         aria-hidden="true">
                        <path v-for="(d, i) in gpsPaths" :key="i" :d="d" fill="none" stroke="#fde68a" stroke-opacity="0.75" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" />
                    </svg>
                    <p v-if="gps.km >= 42"
                       class="reveal text-center text-white/70 mt-4 d-3">That's {{ (gps.km / 42.195).toFixed(1) }} marathons.</p>
                </template>
                <!-- Share -->
                <template v-else-if="current.id === 'share'">
                    <p class="reveal text-3xl font-extrabold">Make it shareable</p>
                    <p class="reveal text-white/70 mt-1 d-1">Cards leave out everything private.</p>
                    <div class="reveal grid grid-cols-2 gap-3 mt-6 pointer-events-auto d-2">
                        <RouterLink v-for="c in shareCards" :key="c.id" :to="{ path: `/journal/history/year/${year}`, query: c.id === 'receipt' ? {} : { card: c.id } }" class="bg-white/10 hover:bg-white/20 rounded-2xl p-4 flex flex-col gap-2">
                        <i :class="c.icon" class="text-2xl"></i>
                        <span class="font-medium">{{ c.label }}</span>
                        </RouterLink>
                    </div>
                </template>
                <!-- Letter to next year -->
                <template v-else-if="current.id === 'letter-out'">
                    <i class="reveal ph ph-envelope-simple text-5xl text-amber-200"></i>
                    <p class="reveal text-3xl font-extrabold mt-4 d-1">A letter to {{ year + 1 }}</p>
                    <p class="reveal text-white/70 mt-1 d-1">
                        It's encrypted and opens as the first slide of your {{ year + 1 }} story.
                    </p>
                    <div class="reveal mt-5 pointer-events-auto d-2">
                        <label for="letter" class="sr-only">Your letter to {{ year + 1 }}</label>
                        <textarea id="letter"
                                  v-model="letterDraft"
                                  rows="7"
                                  maxlength="5000"
                                  placeholder="What do you hope for? What do you want to remember?"
                                  class="w-full rounded-2xl bg-white/10 placeholder-white/40 p-4 text-base leading-relaxed focus:outline-none focus:ring-2 focus:ring-amber-200 resize-none"></textarea>
                        <div class="flex items-center gap-3 mt-3">
                            <button type="button"
                                    @click="writeLetter"
                                    :disabled="!letterDraft.trim() || letterSaving || letterDraft === (letterOut?.text ?? '')"
                                    class="px-5 py-2.5 rounded-xl bg-amber-300 text-stone-900 font-semibold disabled:opacity-40">
                                {{ letterSaving ? 'Sealing…' : letterOut ? 'Update letter' : 'Seal the letter' }}
                            </button>
                            <span v-if="letterSaved"
                                  class="text-sm text-amber-200"><i class="ph ph-check"></i> Saved for {{ year + 1 }}</span>
                            <span v-if="letterError" class="text-sm text-orange-300">{{ letterError }}</span>
                        </div>
                    </div>
                </template>
                <!-- Outro -->
                <template v-else-if="current.id === 'outro'">
                    <DuckIcon bg="transparent" class="reveal w-20 h-20 text-amber-300" />
                    <p class="reveal text-4xl font-extrabold mt-6 d-1">That was {{ year }}.</p>
                    <p class="reveal text-xl text-white/80 mt-2 d-2">Thanks for showing up for yourself.</p>
                    <button type="button"
                            @click.stop="index = 0"
                            class="reveal mt-8 self-start px-5 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 font-medium pointer-events-auto d-3">
                        <i class="ph ph-arrow-counter-clockwise"></i> Watch again
                    </button>
                </template>
            </section>
            </Transition>
            <!-- Keyboard and screen-reader navigation -->
            <div class="sr-only">
                <button type="button" @click="prev">Previous slide</button>
                <button type="button" @click="next">Next slide</button>
                <span>Slide {{ index + 1 }} of {{ slides.length }}</span>
            </div>
        </template>
    </div>
</template>
<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { useRoute } from 'vue-router'
import DuckIcon from '@/components/DuckIcon.vue'
import { useKeystoreStore } from '@/stores/keystore'
import { dbGetAll } from '@/lib/db'
import { decryptActivities } from '@/lib/privacy'
import { decryptPayload } from '@/keystore/fields'
import { back } from '@/lib/navigation'
import { getThemes } from '@/api/dreams'
import { loadLetters, saveLetter } from '@/lib/letters'
import { yearSummary } from '@/history/yearReview'
import {
  moodLift, thenVsNow, habitStats, dreamStats, personalBests,
  topWords, peopleMentions, cbtStats, healthTrends,
} from '@/history/insights'
import { loadYearTrack } from '@/history/gps'

const SLIDE_MS = 7000
const WORD_COLORS = ['#fde68a', '#fecaca', '#bbf7d0', '#bfdbfe', '#ddd6fe', '#fed7aa', '#ffffff']

const ks = useKeystoreStore()
const route = useRoute()
const year = Number(route.params.year) || new Date().getFullYear()

const loading = ref(true)
const data = ref(null)
const themes = ref([])
const letters = ref([])
const gps = ref(null)
const showPrivate = ref(true)
const index = ref(0)
const progress = ref(0)
const paused = ref(false)
const reducedMotion = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches

const letterDraft = ref('')
const letterSaving = ref(false)
const letterSaved = ref(false)
const letterError = ref('')

// Derived data

const args = computed(() => data.value && ({
  statuses: data.value.statuses, dreams: data.value.dreams, moods: data.value.moods, activityMap: data.value.activityMap, year,
}))
const s = computed(() => args.value && yearSummary(args.value))
const lift = computed(() => args.value && moodLift(args.value))
const shift = computed(() => args.value && thenVsNow(args.value))
const habitData = computed(() => (args.value ? habitStats({ ...args.value, habits: data.value.habits }) : []))
const dreamData = computed(() => args.value && dreamStats({ ...args.value, themes: themes.value }))
const bests = computed(() => (args.value ? personalBests(args.value) : []))
const prevYear = computed(() => {
  if (!args.value || !s.value) return null
  const now = s.value.isCurrent ? new Date(year - 1, s.value.end.getMonth(), s.value.end.getDate()) : new Date(year, 0, 1)
  const p = yearSummary({ ...args.value, year: year - 1, now })
  return p.daysLogged ? p : null
})
const words = computed(() => (args.value ? topWords({ ...args.value, limit: 36 }) : []))
const people = computed(() => (args.value ? peopleMentions({ ...args.value, people: data.value.people }) : []))
const cbt = computed(() => (data.value ? cbtStats({ records: data.value.cbt, year }) : { total: 0 }))
const health = computed(() => (data.value ? healthTrends({ logs: data.value.healthLogs, year }) : []))
const letterIn = computed(() => letters.value.filter(l => l.for_year === year).at(-1) ?? null)
const letterOut = computed(() => letters.value.filter(l => l.for_year === year + 1).at(-1) ?? null)
const moodTotal = computed(() => s.value?.moodBreakdown.reduce((a, b) => a + b.count, 0) ?? 0)

const compareRows = computed(() => {
  const a = prevYear.value
  const b = s.value
  if (!a || !b) return []
  const num = (label, f) => ({ label, a: f(a).toLocaleString(), b: f(b).toLocaleString(), dir: Math.sign(f(b) - f(a)) })
  const rows = [num('Days logged', x => x.daysLogged), num('Entries', x => x.entries), num('Longest streak', x => x.longestStreak)]
  if (a.words || b.words) rows.push(num('Words', x => x.words))
  if (a.overallMood || b.overallMood) {
    const d = (b.avgMood ?? 0) - (a.avgMood ?? 0)
    rows.push({ label: 'Mood', a: a.overallMood?.name ?? '—', b: b.overallMood?.name ?? '—', dir: Math.abs(d) < 0.15 ? 0 : Math.sign(d) })
  }
  return rows
})

const shareCards = computed(() => {
  const list = [
    { id: 'receipt', label: 'Receipt', icon: 'ph ph-receipt' },
    { id: 'rings', label: 'Rings', icon: 'ph ph-sun-horizon' },
    { id: 'snapshots', label: 'Snapshots', icon: 'ph ph-images-square' },
  ]
  if (lift.value?.lifts.length) list.push({ id: 'lift', label: 'Boosters', icon: 'ph ph-arrow-fat-up' })
  if (habitData.value.length) list.push({ id: 'habits', label: 'Habits', icon: 'ph ph-check-circle' })
  if (dreamData.value) list.push({ id: 'dreams', label: 'Dreams', icon: 'ph ph-moon-stars' })
  if (shift.value) list.push({ id: 'shift', label: 'Then vs now', icon: 'ph ph-arrows-left-right' })
  if (prevYear.value) list.push({ id: 'compare', label: 'Year vs year', icon: 'ph ph-scales' })
  return list
})

const PRIVATE_IDS = new Set(['letter-in', 'words', 'people', 'cbt', 'health', 'gps'])
// Whether any private slide exists, so the on/off switch only shows when it does something
const hasPrivate = computed(() => !!(letterIn.value || words.value.length >= 8 || people.value.length
  || cbt.value.total || health.value.length || gps.value?.km >= 1))
const BG = {
  'letter-in': 'linear-gradient(160deg,#3b2f7a,#1e1b4b)',
  intro: 'linear-gradient(160deg,#c05530,#e08f62)',
  days: 'linear-gradient(160deg,#36694c,#1e3829)',
  top: 'linear-gradient(160deg,#9e4226,#692e21)',
  mood: 'linear-gradient(160deg,#1e3829,#2b543d)',
  lift: 'linear-gradient(160deg,#b45309,#78350f)',
  shift: 'linear-gradient(160deg,#803623,#c05530)',
  habits: 'linear-gradient(160deg,#244432,#488460)',
  dreams: 'linear-gradient(170deg,#13123a,#3b2f7a)',
  bests: 'linear-gradient(160deg,#a16207,#713f12)',
  compare: 'linear-gradient(160deg,#292524,#44403c)',
  words: 'linear-gradient(160deg,#4c1d95,#1e1b4b)',
  people: 'linear-gradient(160deg,#9f1239,#4c0519)',
  cbt: 'linear-gradient(160deg,#5b21b6,#312e81)',
  health: 'linear-gradient(160deg,#065f46,#064e3b)',
  gps: 'linear-gradient(160deg,#0c4a6e,#082f49)',
  share: 'linear-gradient(160deg,#c05530,#9e4226)',
  'letter-out': 'linear-gradient(160deg,#1e1b4b,#3b2f7a)',
  outro: 'linear-gradient(160deg,#1e3829,#13123a)',
}

const slides = computed(() => {
  if (!s.value) return [{ id: 'outro', bg: BG.outro }]
  const ids = []
  if (letterIn.value) ids.push('letter-in')
  ids.push('intro', 'days')
  if (s.value.topActivities.length) ids.push('top')
  if (s.value.overallMood && s.value.moodBreakdown.length) ids.push('mood')
  if (lift.value?.lifts.length) ids.push('lift')
  if (shift.value && (shift.value.pickedUp || shift.value.faded || shift.value.moodChange != null)) ids.push('shift')
  if (habitData.value.length) ids.push('habits')
  if (dreamData.value) ids.push('dreams')
  if (bests.value.length) ids.push('bests')
  if (prevYear.value) ids.push('compare')
  if (words.value.length >= 8) ids.push('words')
  if (people.value.length) ids.push('people')
  if (cbt.value.total) ids.push('cbt')
  if (health.value.length) ids.push('health')
  if (gps.value?.km >= 1) ids.push('gps')
  ids.push('share', 'letter-out', 'outro')
  return ids
    .filter(id => showPrivate.value || !PRIVATE_IDS.has(id))
    .map(id => ({ id, bg: BG[id], private: PRIVATE_IDS.has(id), interactive: id === 'letter-out' || id === 'outro' || id === 'share' }))
})

// Keep the same slide on screen when slides appear or vanish (GPS loading
// late, the private toggle) by remembering the current slide's id.
const currentId = ref(null)
const current = computed(() => slides.value[index.value] ?? slides.value.at(-1))
watch(index, i => { currentId.value = slides.value[i]?.id ?? null; progress.value = 0 })
watch(slides, list => {
  const i = list.findIndex(x => x.id === currentId.value)
  if (i !== -1 && i !== index.value) index.value = i
  else if (i === -1 && index.value >= list.length) index.value = list.length - 1
})

// Formatting

function pct(n, total) { return total ? Math.round((n / total) * 100) : 0 }
function fmtLong(iso) { return iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }) : '' }
function fmtShort(d) { return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) }
function fmtVal(v) { return Number.isInteger(v) ? v : Number(v).toFixed(1) }
function wordSize(count) {
  const max = words.value[0]?.count ?? 1
  const min = words.value.at(-1)?.count ?? 1
  return Math.round(14 + ((count - min) / Math.max(1, max - min)) * 30)
}
function sparkline(h) {
  const t0 = h.points[0].t.getTime()
  const t1 = h.points.at(-1).t.getTime()
  const span = Math.max(1, t1 - t0)
  const range = Math.max(1e-9, h.max - h.min)
  return h.points.map(p => `${((p.t - t0) / span) * 200},${38 - ((p.v - h.min) / range) * 36}`).join(' ')
}
const gpsPaths = computed(() => {
  const g = gps.value
  if (!g) return []
  const { minLat, maxLat, minLon, maxLon } = g.bounds
  const k = Math.cos(((minLat + maxLat) / 2) * Math.PI / 180)
  const w = Math.max(1e-6, (maxLon - minLon) * k)
  const h = Math.max(1e-6, maxLat - minLat)
  const scale = 280 / Math.max(w, h)
  const ox = (300 - w * scale) / 2
  const oy = (300 - h * scale) / 2
  return g.segments.map(seg => seg.map((p, i) => {
    const x = ox + (p.lon - minLon) * k * scale
    const y = oy + (maxLat - p.lat) * scale
    return `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`
  }).join(''))
})

// Playback

function next() {
  if (index.value < slides.value.length - 1) index.value++
}
function prev() {
  if (index.value > 0) index.value--
}
// The story is a page of its own, so the regular back handling applies:
// back to where it was opened from, or up to the year's review.
function close() {
  back()
}

let holdTimer = null
let held = false
function holdStart() {
  held = false
  holdTimer = setTimeout(() => { held = true; paused.value = true }, 300)
}
function holdEnd(e) {
  clearTimeout(holdTimer)
  if (held) {
    paused.value = false
    e.preventDefault()
    // swallow the click that follows a long press
    window.addEventListener('click', ev => ev.stopPropagation(), { capture: true, once: true })
  }
}

let raf = null
let last = 0
function tick(t) {
  const dt = last ? t - last : 0
  last = t
  if (!loading.value && !paused.value && !reducedMotion && !current.value?.interactive && document.visibilityState === 'visible') {
    progress.value = Math.min(1, progress.value + dt / SLIDE_MS)
    if (progress.value >= 1) next()
  }
  raf = requestAnimationFrame(tick)
}

function onKey(e) {
  if (e.target?.tagName === 'TEXTAREA' || e.target?.tagName === 'INPUT') return
  if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); next() }
  else if (e.key === 'ArrowLeft') prev()
  else if (e.key === 'Escape') close()
}

// Letter

watch(letterOut, l => { if (l && !letterDraft.value) letterDraft.value = l.text })

async function writeLetter() {
  letterSaving.value = true
  letterError.value = ''
  letterSaved.value = false
  try {
    await saveLetter(ks, { existing: letterOut.value, forYear: year + 1, text: letterDraft.value.trim() })
    letters.value = await loadLetters(ks)
    letterSaved.value = true
  } catch (e) {
    console.error('[story] letter save failed', e)
    letterError.value = 'Could not save the letter.'
  } finally {
    letterSaving.value = false
  }
}

// Data

async function decryptHealthLogs(rawLogs) {
  const logs = await ks.decryptAll(rawLogs)
  return Promise.all(logs.map(async log => {
    if (!log.records?.length) return log
    const records = await Promise.all(log.records.map(async r => {
      const rec = r.encrypted_payload ? await decryptPayload(ks.dataKey, r.encrypted_payload).catch(() => ({})) : {}
      const par = r.parameter?.encrypted_payload ? await decryptPayload(ks.dataKey, r.parameter.encrypted_payload).catch(() => ({})) : {}
      return { ...r, ...rec, parameter: { ...r.parameter, ...par } }
    }))
    return { ...log, records }
  }))
}

async function load() {
  if (!ks.dataKey) return
  loading.value = true
  try {
    const [st, mo, ac, cat, dr, hab, cb, hl, pp] = await Promise.all([
      'statuses', 'moods', 'activities', 'activity_categories', 'dreams', 'habits', 'cbt_records', 'health_logs', 'people',
    ].map(name => dbGetAll(name).catch(() => [])))
    const [statuses, moods, activities, dreams, habits, cbt, healthLogs, people] = await Promise.all([
      ks.decryptAll(st), ks.decryptAll(mo), decryptActivities(ks, ac, cat), ks.decryptAll(dr),
      ks.decryptAll(hab), ks.decryptAll(cb), decryptHealthLogs(hl), ks.decryptAll(pp),
    ])
    data.value = {
      statuses, moods, dreams, habits, cbt, healthLogs, people,
      activityMap: Object.fromEntries(activities.map(a => [a.id, a])),
    }
    letters.value = await loadLetters(ks).catch(() => [])
  } finally {
    loading.value = false
  }
  currentId.value = slides.value[0]?.id ?? null
  getThemes().then(t => { themes.value = t ?? [] }).catch(() => {})
  // The track can take a while to decrypt; its slide joins when ready.
  loadYearTrack(ks, year).then(g => { gps.value = g }).catch(e => console.info('[story] no GPS track', e?.message ?? e))
}

watch(() => ks.dataKey, k => { if (k && !data.value) load() })
onMounted(() => {
  if (ks.dataKey) load()
  raf = requestAnimationFrame(tick)
  window.addEventListener('keydown', onKey)
  // ?slide=<id> opens the story at that slide once the data is in
  if (route.query.slide) {
    const stop = watch([slides, loading], ([list, isLoading]) => {
      if (isLoading) return
      const i = list.findIndex(x => x.id === route.query.slide)
      if (i !== -1) { index.value = i; stop() }
    }, { immediate: true })
  }
})
onUnmounted(() => {
  cancelAnimationFrame(raf)
  window.removeEventListener('keydown', onKey)
})
</script>
<style scoped>
.d-1 { --d: 1; }
.d-2 { --d: 2; }
.d-3 { --d: 3; }
/* Offsets below the status bar (--sat is the safe-area inset) */
.safe-progress { padding-top: calc(var(--sat, 0px) + 0.75rem); }
.safe-controls { top: calc(var(--sat, 0px) + 1.5rem); }
.safe-badge { top: calc(var(--sat, 0px) + 4.25rem); }
.safe-section { padding-top: calc(var(--sat, 0px) + 5rem); padding-bottom: 4rem; }
.reveal {
  animation: reveal 0.6s cubic-bezier(0.2, 0.7, 0.2, 1) both;
  animation-delay: calc(var(--d, 0) * 0.18s);
}
.grow-bar {
  animation: grow 0.9s cubic-bezier(0.2, 0.7, 0.2, 1) both;
  animation-delay: 0.5s;
  transform-origin: left;
}
@keyframes reveal {
  from { opacity: 0; transform: translateY(14px); }
  to { opacity: 1; transform: none; }
}
@keyframes grow {
  from { transform: scaleX(0); }
  to { transform: scaleX(1); }
}
.slide-enter-active, .slide-leave-active { transition: opacity 0.25s ease; }
.slide-enter-from, .slide-leave-to { opacity: 0; }
.story { transition: background 0.5s ease; touch-action: manipulation; }
@media (prefers-reduced-motion: reduce) {
  .reveal, .grow-bar { animation: none; }
  .slide-enter-active, .slide-leave-active, .story { transition: none; }
}
</style>
