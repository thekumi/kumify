<template>
    <div class="pb-nav">
        <TopBar title="Me" />
        <div class="px-4 py-4 space-y-3">
            <!-- User card -->
            <div class="bg-white rounded-2xl border border-stone-100 shadow-sm p-5 flex items-center gap-4">
                <div class="w-14 h-14 rounded-full bg-clay-100 flex items-center justify-center shrink-0">
                    <i class="ph ph-user text-3xl text-clay-600"></i>
                </div>
                <div>
                    <p class="font-semibold text-stone-800 text-lg">{{ auth.user?.display_name || auth.user?.username || '…' }}</p>
                    <p class="text-sm text-stone-400">{{ auth.user?.email }}</p>
                </div>
            </div>
            <!-- Navigation links -->
            <div class="bg-white rounded-2xl border border-stone-100 shadow-sm overflow-hidden divide-y divide-stone-50">
                <RouterLink v-for="item in links" :key="item.to" :to="item.to" class="flex items-center gap-3 px-4 py-4 hover:bg-stone-50 transition-colors">
                <div class="w-8 h-8 rounded-full flex items-center justify-center shrink-0"
                     :class="item.bg">
                    <i :class="[item.icon, item.color, 'text-lg']"></i>
                </div>
                <p class="flex-1 text-sm font-medium text-stone-700">{{ item.label }}</p>
                <i class="ph ph-caret-right text-stone-300"></i>
                </RouterLink>
            </div>
            <!-- Device preferences -->
            <div class="bg-white rounded-2xl border border-stone-100 shadow-sm px-4 py-4 flex items-center gap-3">
                <div class="w-8 h-8 rounded-full bg-sky-100 flex items-center justify-center shrink-0">
                    <i class="ph ph-image text-lg text-sky-600"></i>
                </div>
                <div class="flex-1 min-w-0">
                    <p class="text-sm font-medium text-stone-700">Reduce image size</p>
                    <p class="text-xs text-stone-400 mt-0.5">Shrinks large photos before upload. Applies to this device.</p>
                </div>
                <button type="button"
                        role="switch"
                        :aria-checked="reduceImages"
                        aria-label="Reduce image size"
                        @click="toggleReduceImages"
                        class="relative w-10 h-5 rounded-full transition-colors shrink-0"
                        :class="reduceImages ? 'bg-clay-600' : 'bg-stone-200'">
                    <span class="absolute top-0.5 left-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform"
                          :class="reduceImages ? 'translate-x-5' : 'translate-x-0'"></span>
                </button>
            </div>
            <!-- Staff-only section -->
            <div v-if="auth.user?.is_staff"
                 class="bg-white rounded-2xl border border-stone-100 shadow-sm overflow-hidden divide-y divide-stone-50">
                <p class="px-4 pt-3 pb-1 text-xs font-semibold text-stone-400 uppercase tracking-wider">Administration</p>
                <RouterLink to="/me/module-admin" class="flex items-center gap-3 px-4 py-4 hover:bg-stone-50 transition-colors">
                <div class="w-8 h-8 rounded-full bg-stone-100 flex items-center justify-center shrink-0">
                    <i class="ph ph-puzzle-piece text-lg text-stone-500"></i>
                </div>
                <p class="flex-1 text-sm font-medium text-stone-700">Modules</p>
                <i class="ph ph-caret-right text-stone-300"></i>
                </RouterLink>
                <RouterLink to="/me/error-log" class="flex items-center gap-3 px-4 py-4 hover:bg-stone-50 transition-colors">
                <div class="w-8 h-8 rounded-full bg-red-100 flex items-center justify-center shrink-0">
                    <i class="ph ph-warning text-lg text-red-500"></i>
                </div>
                <p class="flex-1 text-sm font-medium text-stone-700">Error Log</p>
                <i class="ph ph-caret-right text-stone-300"></i>
                </RouterLink>
            </div>
            <!-- Resync -->
            <button type="button"
                    @click="handleResync"
                    :disabled="syncing"
                    class="w-full py-3.5 rounded-2xl border border-stone-200 bg-white text-stone-600 text-sm font-semibold hover:bg-stone-50 transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
                <i class="ph ph-arrows-clockwise" :class="syncing ? 'animate-spin' : ''"></i>
                {{ syncing ? 'Syncing…' : 'Resync data' }}
            </button>
            <!-- Logout -->
            <button type="button"
                    @click="handleLogout"
                    class="w-full py-3.5 rounded-2xl border border-red-100 bg-white text-red-600 text-sm font-semibold hover:bg-red-50 transition-colors">
                Sign out
            </button>
            <!-- Versions, for bug reports. Selectable so they can be copied. -->
            <p class="text-center text-xs text-stone-400 select-text pt-1">
                MoodyDuck {{ spaVersion }}
                <template v-if="serverVersion && serverVersion !== spaVersion"> · Server {{ serverVersion }}</template>
                <template v-if="appVersion"> · Android app {{ appVersion }}</template>
            </p>
        </div>
        <BottomNav />
    </div>
</template>
<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import TopBar from '@/components/TopBar.vue'
import BottomNav from '@/components/BottomNav.vue'
import { useAuthStore } from '@/stores/auth'
import { getReduceImages, setReduceImages } from '@/lib/imageResize'
import { useSyncStore } from '@/stores/sync'
import { getServerInfo } from '@/api/auth'
import { spaVersion, androidAppVersion } from '@/lib/version'

const auth = useAuthStore()
const router = useRouter()
const sync = useSyncStore()
const syncing = computed(() => sync.syncing)

const appVersion = androidAppVersion()
// Shown only when it differs from the SPA's, i.e. an update hasn't been
// applied yet.
const serverVersion = ref(null)
onMounted(async () => {
  try {
    serverVersion.value = (await getServerInfo()).version ?? null
  } catch { /* offline */ }
})

const links = [
  { to: '/me/profile',    label: 'Profile',              icon: 'ph ph-identification-card', bg: 'bg-clay-100',   color: 'text-clay-600' },
  { to: '/me/devices',    label: 'Devices & Keys',       icon: 'ph ph-devices',             bg: 'bg-blue-100',   color: 'text-blue-600' },
  { to: '/me/key-backup', label: 'Key Backup',           icon: 'ph ph-shield-check',        bg: 'bg-green-100',  color: 'text-green-600' },
  { to: '/me/security',   label: 'Privacy & Security',   icon: 'ph ph-lock',                bg: 'bg-amber-100',  color: 'text-amber-600' },
  { to: '/me/emergency',  label: 'Emergency Info',        icon: 'ph ph-first-aid',           bg: 'bg-red-100',    color: 'text-red-600' },
  { to: '/me/properties',     label: 'Custom Properties',  icon: 'ph ph-sliders-horizontal',  bg: 'bg-purple-100',  color: 'text-purple-600' },
  { to: '/me/notifications',  label: 'Notifications',      icon: 'ph ph-bell',                bg: 'bg-yellow-100',  color: 'text-yellow-600' },
  { to: '/me/modules',           label: 'Navigation',         icon: 'ph ph-navigation-arrow',    bg: 'bg-teal-100',    color: 'text-teal-600' },
  { to: '/people',               label: 'People',             icon: 'ph ph-users',               bg: 'bg-violet-100',  color: 'text-violet-600' },
  { to: '/gps',                  label: 'GPS Tracks',         icon: 'ph ph-map-trifold',         bg: 'bg-emerald-100', color: 'text-emerald-600' },
  { to: '/planner/settings',     label: 'Planner',            icon: 'ph ph-calendar-dots',       bg: 'bg-indigo-100',  color: 'text-indigo-600' },
  { to: '/me/backup',          label: 'Export & Import',    icon: 'ph ph-archive',             bg: 'bg-sky-100',     color: 'text-sky-600' },
  { to: '/me/import/daylio',   label: 'Import from Daylio', icon: 'ph ph-download-simple',     bg: 'bg-orange-100',  color: 'text-orange-600' },
]

const reduceImages = ref(getReduceImages())

function toggleReduceImages() {
  reduceImages.value = !reduceImages.value
  setReduceImages(reduceImages.value)
}

function handleResync() {
  sync.trigger({ force: true })
}

function handleLogout() {
  auth.logout()
  router.replace('/login')
}
</script>
