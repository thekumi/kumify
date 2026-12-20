import { clientsClaim } from 'workbox-core'
import { precacheAndRoute, createHandlerBoundToURL } from 'workbox-precaching'
import { registerRoute, NavigationRoute } from 'workbox-routing'
import { NetworkFirst } from 'workbox-strategies'
import { ExpirationPlugin } from 'workbox-expiration'
import { CacheableResponsePlugin } from 'workbox-cacheable-response'

clientsClaim()
precacheAndRoute(self.__WB_MANIFEST)

self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting()
})

const denylist = [/^\/api\//, /^\/admin\//, /^\/accounts\//, /^\/oidc\//, /^\/sw\.js/]
registerRoute(
  new NavigationRoute(createHandlerBoundToURL('/static/spa/index.html'), { denylist })
)

// Incremental sync requests carry a fresh ?since= cursor (or an ?ids= batch)
// every time, so a cached copy is never matched again, and their data already
// lands in IndexedDB. Caching them only pushed the entries offline mode needs
// out of the size-capped cache, so they go straight to the network.
function isSyncRequest(url) {
  return url.searchParams.has('since') || url.searchParams.has('ids')
}

registerRoute(
  ({ url }) => url.pathname.startsWith('/api/') && !isSyncRequest(url),
  new NetworkFirst({
    cacheName: 'api-cache',
    networkTimeoutSeconds: 3,
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxEntries: 300, maxAgeSeconds: 7 * 24 * 60 * 60 }),
    ],
  })
)

// Plugin bundles are served from /static/ outside the precached SPA build, so
// keep a copy of each for when the server can't be reached.
registerRoute(
  ({ url, request }) => url.origin === self.location.origin
    && url.pathname.startsWith('/static/')
    && !url.pathname.startsWith('/static/spa/')
    && request.destination === 'script',
  new NetworkFirst({
    cacheName: 'plugin-cache',
    networkTimeoutSeconds: 3,
    plugins: [
      new CacheableResponsePlugin({ statuses: [200] }),
      new ExpirationPlugin({ maxEntries: 50 }),
    ],
  })
)

// Wake-up push — the SW decides what to show based on local state.
self.addEventListener('push', event => {
  // Pushes that carry their own message (e.g. the yearly review) are shown
  // as sent; everything else is a wake-up and the SW writes the text.
  let data = null
  try { data = event.data?.json() ?? null } catch {}
  if (data?.kind === 'year_review') {
    event.waitUntil(self.registration.showNotification(data.title || 'MoodyDuck', {
      body: data.body,
      icon: '/static/spa/icons/icon.svg',
      badge: '/static/spa/icons/icon.svg',
      tag: 'moodyduck-year-review',
      data: { url: data.url || '/' },
    }))
    return
  }
  event.waitUntil(
    (async () => {
      // Check the API cache for habits and recent mood logs to build a
      // relevant message without needing decryption.
      let body = 'Time to check in!'
      try {
        const [habitsResp, statusesResp] = await Promise.all([
          caches.match('/api/habits/'),
          caches.match('/api/statuses/?limit=1'),
        ])
        const habits = habitsResp ? await habitsResp.json() : null
        const statuses = statusesResp ? await statusesResp.json() : null
        const habitCount = habits?.results?.length ?? habits?.length ?? 0
        const lastEntry = statuses?.results?.[0] ?? statuses?.[0] ?? null
        const lastDate = lastEntry?.timestamp ? new Date(lastEntry.timestamp) : null
        const today = new Date()
        const loggedToday = lastDate && lastDate.toDateString() === today.toDateString()

        if (!loggedToday && habitCount > 0) {
          body = `Log your mood and check your ${habitCount} habit${habitCount !== 1 ? 's' : ''}!`
        } else if (!loggedToday) {
          body = 'How are you feeling today?'
        } else if (habitCount > 0) {
          body = `Don't forget your ${habitCount} habit${habitCount !== 1 ? 's' : ''} today.`
        }
      } catch {}

      return self.registration.showNotification('MoodyDuck', {
        body,
        icon: '/static/spa/icons/icon.svg',
        badge: '/static/spa/icons/icon.svg',
        tag: 'moodyduck-reminder',
        actions: [
          { action: 'log', title: 'Log mood' },
        ],
        data: { url: '/', actionUrls: { log: '/mood/new' } },
      })
    })()
  )
})

self.addEventListener('notificationclick', event => {
  event.notification.close()
  const data = event.notification.data ?? {}
  const url = (event.action && data.actionUrls?.[event.action]) ?? data.url ?? '/'
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(windowClients => {
      const existing = windowClients.find(c => 'focus' in c)
      if (existing) {
        existing.navigate(url)
        return existing.focus()
      }
      return clients.openWindow(url)
    })
  )
})
