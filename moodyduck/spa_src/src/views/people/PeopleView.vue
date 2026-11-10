<template>
    <div class="pb-nav">
        <TopBar title="People">
        <template #actions>
            <RouterLink to="/people/new" class="w-8 h-8 flex items-center justify-center rounded-full bg-violet-100 hover:bg-violet-200 transition-colors">
            <i class="ph ph-plus text-violet-700"></i>
            </RouterLink>
        </template>
        </TopBar>
        <div v-if="loading" class="flex justify-center py-16">
            <div class="w-8 h-8 border-4 border-violet-200 border-t-violet-600 rounded-full animate-spin"></div>
        </div>
        <div v-else-if="!people.length"
             class="flex flex-col items-center justify-center py-20 px-6 text-center">
            <i class="ph ph-users text-6xl text-stone-300 mb-4"></i>
            <p class="text-stone-500 font-medium">No people yet</p>
            <RouterLink to="/people/new" class="mt-4 px-5 py-2.5 bg-violet-600 text-white rounded-xl text-sm font-medium hover:bg-violet-700 transition-colors">
            Add person
            </RouterLink>
        </div>
        <div v-else class="px-4 mt-4 space-y-2">
            <!-- Emergency contacts section -->
            <div v-if="emergency.length"
                 class="bg-white rounded-2xl border border-red-100 shadow-sm overflow-hidden">
                <p class="text-xs font-semibold text-red-500 uppercase tracking-wider px-4 pt-3 pb-1">Emergency contacts</p>
                <ul class="divide-y divide-stone-50">
                    <li v-for="p in emergency" :key="p.id" class="flex items-center">
                        <RouterLink :to="`/people/${p.id}/edit`" class="flex items-center gap-3 px-4 py-3.5 hover:bg-stone-50 transition-colors flex-1 min-w-0">
                        <div class="w-9 h-9 rounded-full bg-red-100 flex items-center justify-center shrink-0">
                            <i class="ph ph-first-aid text-red-500 text-lg"></i>
                        </div>
                        <div class="flex-1 min-w-0">
                            <p class="text-sm font-semibold text-stone-800 truncate">{{ p.name }}</p>
                            <p class="text-xs text-stone-400 truncate">{{ [p.relationship, firstOf(p.phones, p.phone)].filter(Boolean).join(' · ') }}</p>
                        </div>
                        </RouterLink>
                        <template v-if="isAndroid && firstOf(p.phones, p.phone)">
                            <button type="button"
                                    @click="dialPhone(firstOf(p.phones, p.phone))"
                                    class="p-2.5 rounded-full bg-green-50 text-green-600 active:bg-green-100 mr-1">
                                <i class="ph ph-phone text-lg"></i>
                            </button>
                            <button type="button"
                                    @click="openSms(firstOf(p.phones, p.phone))"
                                    class="p-2.5 rounded-full bg-sky-50 text-sky-600 active:bg-sky-100 mr-3">
                                <i class="ph ph-chat-circle-text text-lg"></i>
                            </button>
                        </template>
                        <i v-else class="ph ph-caret-right text-stone-300 shrink-0 mr-4"></i>
                    </li>
                </ul>
            </div>
            <!-- All people -->
            <div class="bg-white rounded-2xl border border-stone-100 shadow-sm overflow-hidden">
                <ul class="divide-y divide-stone-50">
                    <li v-for="p in others" :key="p.id" class="flex items-center">
                        <RouterLink :to="`/people/${p.id}/edit`" class="flex items-center gap-3 px-4 py-3.5 hover:bg-stone-50 transition-colors flex-1 min-w-0">
                        <div class="w-9 h-9 rounded-full bg-violet-100 flex items-center justify-center shrink-0">
                            <span class="text-sm font-semibold text-violet-600">{{ p.name.charAt(0).toUpperCase() }}</span>
                        </div>
                        <div class="flex-1 min-w-0">
                            <p class="text-sm font-semibold text-stone-800 truncate">{{ p.name }}<span v-if="p.nickname" class="font-normal text-stone-400"> ({{ p.nickname }})</span></p>
                            <p class="text-xs text-stone-400 truncate">{{ [p.relationship, firstOf(p.phones, p.phone)].filter(Boolean).join(' · ') }}</p>
                        </div>
                        </RouterLink>
                        <template v-if="isAndroid && firstOf(p.phones, p.phone)">
                            <button type="button"
                                    @click="dialPhone(firstOf(p.phones, p.phone))"
                                    class="p-2.5 rounded-full bg-green-50 text-green-600 active:bg-green-100 mr-1">
                                <i class="ph ph-phone text-lg"></i>
                            </button>
                            <button type="button"
                                    @click="openSms(firstOf(p.phones, p.phone))"
                                    class="p-2.5 rounded-full bg-sky-50 text-sky-600 active:bg-sky-100 mr-3">
                                <i class="ph ph-chat-circle-text text-lg"></i>
                            </button>
                        </template>
                        <i v-else class="ph ph-caret-right text-stone-300 shrink-0 mr-4"></i>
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
import { useKeystoreStore } from '@/stores/keystore'
import { dbGetAll } from '@/lib/db'

const ks = useKeystoreStore()
const people = ref([])
const raw = ref([])
const loading = ref(true)
const isAndroid = typeof window !== 'undefined' && !!window.Android

const firstOf = (arr, fallback) => Array.isArray(arr) ? arr[0] : (fallback ?? null)

function dialPhone(number) { window.Android.dialPhone(number) }
function openSms(number) { window.Android.openSms(number, '') }

const emergency = computed(() => people.value.filter(p => p.emergency_contact))
const others = computed(() => people.value.filter(p => !p.emergency_contact))

async function applyDecryption() { people.value = await ks.decryptAll(raw.value) }
watch(() => ks.dataKey, (key) => { if (key) applyDecryption() })

onMounted(async () => {
  raw.value = await dbGetAll('people')
  await applyDecryption()
  loading.value = false
})
</script>
