<template>
    <nav class="fixed bottom-0 inset-x-0 bg-white border-t border-stone-100 safe-bottom z-50">
        <div class="flex items-center h-16">
            <RouterLink v-for="item in pluginsStore.orderedVisibleNavItems" :key="item.to" :to="item.to" :replace="onTabRoot" class="flex-1 flex flex-col items-center justify-center gap-0.5 py-2 text-xs font-medium transition-colors" :class="isActive(item) ? 'text-clay-600' : 'text-stone-400 hover:text-stone-600'">
            <i :class="[item.icon, 'text-2xl leading-none']"></i>
            <span>{{ item.label }}</span>
            </RouterLink>
            <button type="button"
                    @click="ks.lock()"
                    class="w-12 flex flex-col items-center justify-center gap-0.5 py-2 text-stone-300 hover:text-stone-500 transition-colors"
                    title="Lock">
                <i class="ph ph-lock-simple text-2xl leading-none"></i>
            </button>
        </div>
    </nav>
</template>
<script setup>
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { useKeystoreStore } from '@/stores/keystore'
import { usePluginsStore } from '@/stores/plugins'

const ks = useKeystoreStore()
const route = useRoute()
const pluginsStore = usePluginsStore()

// Hopping between tabs replaces the history entry instead of stacking up, so
// back from any tab leads home rather than through every tab visited.
const onTabRoot = computed(() => pluginsStore.orderedVisibleNavItems.some(item => item.to === route.path))

function isActive(item) {
  if (item.to === '/') return route.path === '/'
  if (item.to === '/journal') return route.path.startsWith('/journal') || route.path.startsWith('/mood')
  return route.path.startsWith(item.to)
}
</script>
