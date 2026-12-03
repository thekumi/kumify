import { ref } from 'vue'

export const updateAvailable = ref(false)
let _reg = null

export function watchForUpdate(registration) {
  _reg = registration

  const track = (sw) => {
    sw.addEventListener('statechange', () => {
      if (sw.state === 'installed' && navigator.serviceWorker.controller) {
        updateAvailable.value = true
      }
    })
  }

  if (registration.installing) track(registration.installing)
  registration.addEventListener('updatefound', () => {
    if (registration.installing) track(registration.installing)
  })
}

// Activates the waiting service worker and reloads into the new version.
// Called directly when the user taps the update banner.
export function applyUpdate() {
  if (!_reg?.waiting) return
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    window.location.reload()
  }, { once: true })
  _reg.waiting.postMessage({ type: 'SKIP_WAITING' })
}

// Resolves once `reg` has an installed worker waiting to take over, or with
// null if there is no new version.
function waitForWaiting(reg) {
  if (reg.waiting) return Promise.resolve(reg.waiting)
  const sw = reg.installing
  if (!sw) return Promise.resolve(null)
  return new Promise((resolve) => {
    sw.addEventListener('statechange', () => {
      if (sw.state === 'installed') resolve(reg.waiting ?? sw)
      else if (sw.state === 'redundant') resolve(null)
    })
  })
}

// Set once the user touches or types anything after the app opened. Until
// then, reloading into a new version costs them nothing.
let _userHasInteracted = false
for (const type of ['pointerdown', 'keydown']) {
  window.addEventListener(type, () => { _userHasInteracted = true }, { once: true, capture: true, passive: true })
}

// Looks for a new version and gets it ready. The app only reloads into it by
// itself when it has just been opened and the user hasn't done anything yet;
// any other time the update banner appears and waits for a tap, so a reload
// never interrupts what someone is doing.
export async function checkForUpdate({ atStart = false } = {}) {
  // Nothing to switch from on the very first install.
  if (!navigator.serviceWorker?.controller) return
  const reg = _reg ?? await navigator.serviceWorker.getRegistration()
  if (!reg) return
  _reg = reg
  if (!reg.waiting) {
    try {
      await reg.update()
    } catch {
      return  // offline: try again next time
    }
  }
  if (!await waitForWaiting(reg)) return
  updateAvailable.value = true
  if (atStart && !_userHasInteracted) applyUpdate()
}
