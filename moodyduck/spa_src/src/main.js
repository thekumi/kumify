import * as _vue from 'vue'
import * as _vueRouter from 'vue-router'
import { createApp, h, markRaw, watch } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router'
import './style.css'
import '@fontsource/inter/400.css'
import '@fontsource/inter/500.css'
import '@fontsource/inter/600.css'
import '@fontsource/inter/700.css'
import '@phosphor-icons/web/regular'
import { isLoggedIn } from '@/api/auth'
import { usePluginsStore, NAV_CACHE_KEYS } from '@/stores/plugins'
import { useKeystoreStore } from '@/stores/keystore'
import { usePluginPermissionsStore } from '@/stores/pluginPermissions'
import { useSyncStore } from '@/stores/sync'
import { back, leave, useBackHandler } from '@/lib/navigation'
import { registerCalendarProvider, registerTaskListProvider } from '@/planner/registry'
import '@/views/health/plannerProviders'
import '@/views/people/plannerProviders'
import '@/views/mood/plannerProviders'
import TopBar from '@/components/TopBar.vue'
import BottomNav from '@/components/BottomNav.vue'

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  import('@/lib/swUpdate').then(({ watchForUpdate, checkForUpdate }) => {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js', { scope: '/' })
        .then((reg) => {
          watchForUpdate(reg)
          checkForUpdate({ atStart: true })
        })
        .catch(err => console.warn('SW registration failed:', err))
    })
  })
}

const app = createApp(App)
const pinia = createPinia()
app.use(pinia)
app.use(router)

const pluginsStore = usePluginsStore(pinia)

const NAV_FETCH_TIMEOUT_MS = 5000

const _keystoreCapability = {
  get status() { return useKeystoreStore(pinia).status },
  encrypt:    (fields) => useKeystoreStore(pinia).encryptPayload(fields),
  decrypt:    (item)   => useKeystoreStore(pinia).decrypt(item),
  decryptAll: (items)  => useKeystoreStore(pinia).decryptAll(items),
}

window.__moodyduck = {
  vue: _vue,
  vueRouter: _vueRouter,
  router,
  addNavItem: (item) => pluginsStore.addNavItem(item),
  registerCalendarProvider,
  registerTaskListProvider,
  components: { TopBar: markRaw(TopBar), BottomNav: markRaw(BottomNav) },
  // Called by the Android app's back button; returns false when there is
  // nowhere left to go so the app can exit. Plugins can use all three.
  back,
  navigation: { back, leave, useBackHandler },
  // Called by the Android app when it resumes after a while. Never reloads:
  // a new version is announced in the update banner for the user to apply.
  checkForUpdate: () => import('@/lib/swUpdate').then(m => m.checkForUpdate()),
}

function _makeRequestKeystore(slug, pluginName) {
  return () => new Promise((resolve) => {
    const key = `moodyduck:perm:${slug}:keystore`
    const stored = localStorage.getItem(key)
    if (stored === 'granted') { resolve(_keystoreCapability); return }
    if (stored === 'denied') { resolve(null); return }
    const permStore = usePluginPermissionsStore(pinia)
    permStore.pending = {
      pluginName,
      grant(remember) {
        if (remember) localStorage.setItem(key, 'granted')
        permStore.pending = null
        resolve(_keystoreCapability)
      },
      deny(remember) {
        if (remember) localStorage.setItem(key, 'denied')
        permStore.pending = null
        resolve(null)
      },
    }
  })
}

// Nav metadata is small and changes rarely, so the last good answer is kept
// and used whenever the server can't be reached; otherwise only Home and Me
// would show while offline.
async function fetchNavData(path, storageKey, headers) {
  try {
    const res = await fetch(path, { headers, signal: AbortSignal.timeout(NAV_FETCH_TIMEOUT_MS) })
    if (res.ok) {
      const data = await res.json()
      localStorage.setItem(storageKey, JSON.stringify(data))
      return data
    }
  } catch { /* fall back to the stored copy */ }
  try {
    return JSON.parse(localStorage.getItem(storageKey))
  } catch {
    return null
  }
}

async function loadPlugins() {
  if (!isLoggedIn()) return
  const headers = { Authorization: `Token ${localStorage.getItem('authToken')}` }

  const [modules, navOrder] = await Promise.all([
    fetchNavData('/api/modules/', NAV_CACHE_KEYS.modules, headers).then(m => m ?? []),
    fetchNavData('/api/nav-order/', NAV_CACHE_KEYS.navOrder, headers),
  ])

  pluginsStore.setModules(modules)
  pluginsStore.setVisibility(modules)
  if (navOrder) pluginsStore.setNavOrder(navOrder)

  for (const mod of modules) {
    if (!mod.bundle_url && mod.nav_path && mod.name) {
      pluginsStore.addNavItem({ to: mod.nav_path, label: mod.name, icon: mod.icon || '' })
    }
  }

  for (const mod of modules) {
    if (!mod.bundle_url) continue
    try {
      const plugin = await import(/* @vite-ignore */ mod.bundle_url)
      if (typeof plugin.install === 'function') {
        await plugin.install({
          ...window.__moodyduck,
          requestKeystore: _makeRequestKeystore(mod.slug, mod.name || mod.slug),
        })
      }
    } catch (e) {
      console.warn(`Failed to load plugin bundle for ${mod.slug}:`, e)
    }
  }
}

let pluginsLoaded = false
watch(
  () => useKeystoreStore(pinia).status,
  async (status) => {
    if (status !== 'ready') return
    const syncStore = useSyncStore(pinia)
    if (!pluginsLoaded) {
      pluginsLoaded = true
      await syncStore.init({ isReady: () => useKeystoreStore(pinia).status === 'ready' })
      syncStore.trigger()
      await loadPlugins()
    } else {
      // Unlocked again after an auto-lock: catch up on changes made elsewhere.
      syncStore.triggerAuto()
    }
  }
)

app.mount('#app')
