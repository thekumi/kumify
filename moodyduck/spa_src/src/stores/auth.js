import { defineStore } from 'pinia'
import { ref } from 'vue'
import { getMe, isLoggedIn, logout as apiLogout } from '@/api/auth'

export const useAuthStore = defineStore('auth', () => {
  const user = ref(null)
  const ready = ref(false)

  async function init() {
    if (!isLoggedIn()) { ready.value = true; return }
    // Trust the stored token straight away, so the keystore boots from
    // IndexedDB and the app opens without waiting on the network. The profile
    // fills in once /me/ answers; a revoked token gets a 401 there, which the
    // API client turns into a redirect to the login page.
    user.value = {}
    window.Android?.notifyLogin?.(localStorage.getItem('authToken') ?? '')
    ready.value = true
    try {
      const me = await getMe()
      if (me) user.value = me
    } catch {
      // Offline or server error: keep the placeholder until the next start.
    }
  }

  function logout() {
    apiLogout()
    user.value = null
    window.Android?.notifyLogout?.()
  }

  return { user, ready, init, logout }
})
