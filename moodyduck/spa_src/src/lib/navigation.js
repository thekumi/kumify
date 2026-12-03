// Back navigation that leads somewhere meaningful instead of blindly replaying
// browser history. Used by the TopBar back button and the Android back button
// (through window.__moodyduck.back), so both behave the same.
//
// Back, in order:
//   1. closes the topmost open overlay (sheet, dialog, image viewer);
//   2. returns to the previous page, if this page was reached inside the app;
//   3. otherwise goes up the page hierarchy, e.g. after opening a deep link
//      from a notification: /mood/5 -> /mood -> /journal -> / -> exit.
//
// Pages that should not stay in history once they are done with (a form
// after saving, a record after deleting it) leave with leave(), so back never
// returns into a submitted form.

import { watch, onScopeDispose } from 'vue'
import router from '@/router'

const backHandlers = []

// Registers `close` as the back action while `isOpen()` is truthy. The most
// recently opened overlay is closed first. If `close` returns false, back is
// left to the system (the Android app exits), which suits blocking screens
// like the lock screen.
export function useBackHandler(isOpen, close) {
  const entry = { close }
  const remove = () => {
    const i = backHandlers.indexOf(entry)
    if (i !== -1) backHandlers.splice(i, 1)
  }
  watch(() => !!isOpen(), (open) => {
    remove()
    if (open) backHandlers.push(entry)
  }, { immediate: true })
  onScopeDispose(remove)
}

// The page one level up from `route`: its meta.up if set, otherwise the
// nearest ancestor path that is itself a page. Null at the root.
export function parentOf(route) {
  const up = route.meta?.up
  if (up) return typeof up === 'function' ? up(route) : up
  const segments = route.path.split('/').filter(Boolean)
  while (segments.length) {
    segments.pop()
    const candidate = '/' + segments.join('/')
    if (router.resolve(candidate).matched.length) return candidate
  }
  return null
}

function previousPath() {
  return router.options.history.state?.back ?? null
}

// Returns true if it handled the back action, false if there is nowhere left
// to go inside the app.
export function back() {
  const handler = backHandlers.at(-1)
  if (handler) return handler.close() !== false

  if (previousPath()) {
    router.back()
    return true
  }
  const up = parentOf(router.currentRoute.value)
  if (up == null) return false
  // Replace rather than push, so the page we came up from doesn't become a
  // "previous page" to bounce back into.
  router.replace(up)
  return true
}

// Leaves the current page for `target` without keeping it in history: goes
// back if `target` is the page before this one, otherwise replaces this page
// with `target`.
export function leave(target) {
  const prev = previousPath()
  if (prev && router.resolve(prev).path === router.resolve(target).path) {
    router.back()
    return Promise.resolve()
  }
  return router.replace(target)
}
