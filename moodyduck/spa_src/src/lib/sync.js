import { api } from '@/api/client'
import { useOfflineStore } from '@/stores/offline'
import {
  dbDeleteMany,
  dbGetAll,
  dbPutMany,
  getSyncMeta,
  setSyncMeta,
} from './db'

// Resources included in sync. `store` must match the IndexedDB store name, the
// `resource_type` values written to DeletionLog and the keys of the server's
// /sync/manifest/ response.
const RESOURCES = [
  { store: 'statuses',           path: '/statuses/'                       },
  { store: 'moods',              path: '/moods/'                          },
  { store: 'activities',         path: '/activities/?include_hidden=true' },
  { store: 'activity_categories',path: '/activity-categories/'            },
  { store: 'dreams',             path: '/dreams/'                         },
  { store: 'habits',             path: '/habits/'                         },
  { store: 'health_logs',        path: '/health/logs/'                    },
  { store: 'cbt_records',        path: '/cbt/records/'                    },
  { store: 'health_parameters',  path: '/health/parameters/'              },
  { store: 'medications',        path: '/health/medications/'             },
  { store: 'vaccinations',       path: '/health/vaccinations/'            },
  { store: 'people',             path: '/friends/'                        },
  { store: 'properties',         path: '/properties/'                     },
  { store: 'calendar_events',    path: '/planner/events/'                 },
  { store: 'tasks',              path: '/planner/tasks/'                  },
  { store: 'letters',            path: '/letters/'                        },
]

// Every cursor is rewound by this much before use. Upserts are idempotent, so
// refetching a few extra rows is cheap, while a tight window drops rows whose
// transaction committed after the previous sync had already read the table.
const OVERLAP_MS = 2 * 60 * 1000

// How often to diff the whole local copy against the server manifest. This is
// the safety net for anything the incremental path misses, and it also covers
// devices that were offline longer than the server keeps its deletion log.
const RECONCILE_INTERVAL_MS = 6 * 60 * 60 * 1000

const ID_BATCH = 100

const cursorKey = store => `cursor:${store}`

function withParam(path, key, value) {
  const sep = path.includes('?') ? '&' : '?'
  return `${path}${sep}${key}=${encodeURIComponent(value)}`
}

function rewind(cursor) {
  return new Date(new Date(cursor).getTime() - OVERLAP_MS).toISOString()
}

// Temp records created offline and optimistic edits awaiting upload must
// never be dropped or overwritten by sync; the offline queue owns them.
function isLocalOnly(record) {
  return record._pending || (typeof record.id === 'number' && record.id < 0)
}

function isNewerThan(record, iso) {
  return !!(record.updated_at && iso && new Date(record.updated_at) > new Date(iso))
}

let _callbacks = []

export function onSyncComplete(fn) {
  _callbacks.push(fn)
}

export function offSyncComplete(fn) {
  _callbacks = _callbacks.filter(f => f !== fn)
}

let _running = null
let _next = null

// A request that arrives mid-sync is not dropped: it runs once the current
// pass finishes, since the server may have changed after that pass read it.
export function sync(opts = {}) {
  if (!_running) {
    _running = _run(opts).finally(() => { _running = null })
    return _running
  }
  if (!_next) {
    const next = { opts: { ...opts } }
    next.promise = _running.then(() => {
      _next = null
      return sync(next.opts)
    })
    _next = next
  } else if (opts.force) {
    _next.opts.force = true
  }
  return _next.promise
}

async function _run({ force = false } = {}) {
  try {
    // Push queued local changes first so the server state we pull includes them.
    const offline = useOfflineStore()
    await offline.sync()

    if (force) {
      await Promise.all(RESOURCES.map(r => setSyncMeta(cursorKey(r.store), null)))
    }

    const results = await Promise.allSettled(RESOURCES.map(_syncResource))
    let ok = true
    results.forEach((r, i) => {
      if (r.status === 'rejected') {
        ok = false
        console.warn(`[sync] failed to sync ${RESOURCES[i].store}:`, r.reason)
      }
    })

    try {
      await _applyDeletions()
    } catch (e) {
      ok = false
      console.warn('[sync] failed to apply deletions:', e)
    }

    if (ok && offline.count === 0 && (force || await _reconcileDue())) {
      try {
        await _reconcile()
      } catch (e) {
        ok = false
        console.warn('[sync] reconciliation failed:', e)
      }
    }

    if (ok) await setSyncMeta('last_sync', new Date().toISOString())
  } catch (e) {
    console.warn('[sync] sync failed:', e)
  } finally {
    _callbacks.forEach(fn => fn())
  }
}

async function _syncResource(resource) {
  const key = cursorKey(resource.store)
  const cursor = await getSyncMeta(key)
  const path = cursor ? withParam(resource.path, 'since', rewind(cursor)) : resource.path
  const { items, syncTime } = await api.getAllWithSyncTime(path)

  if (cursor) {
    await dbPutMany(resource.store, items)
  } else {
    await _replaceStore(resource.store, items, syncTime)
  }
  // Without a server-issued cursor (older server) every pass stays a full fetch.
  if (syncTime) await setSyncMeta(key, syncTime)
}

// Make the store match a complete server listing, keeping local-only records
// and anything written locally after the listing was taken.
async function _replaceStore(store, items, serverTime) {
  const present = new Set(items.map(i => i.id))
  const local = await dbGetAll(store)
  const stale = local
    .filter(r => !present.has(r.id) && !isLocalOnly(r) && !isNewerThan(r, serverTime))
    .map(r => r.id)
  await dbPutMany(store, items)
  await dbDeleteMany(store, stale)
}

async function _applyDeletions() {
  const key = 'cursor:deletions'
  const cursor = await getSyncMeta(key)
  const path = cursor
    ? withParam('/sync/deletions/', 'since', rewind(cursor))
    : '/sync/deletions/'
  const { items: deletions, syncTime } = await api.getAllWithSyncTime(path)

  const byStore = {}
  for (const d of deletions) {
    (byStore[d.resource_type] ??= []).push(d)
  }
  await Promise.all(Object.entries(byStore).map(async ([store, entries]) => {
    if (!RESOURCES.some(r => r.store === store)) return
    const local = new Map((await dbGetAll(store)).map(r => [r.id, r]))
    // A record updated after its deletion was logged is a different row that
    // reused the id (MariaDB can hand out deleted auto-increment ids again).
    const ids = entries
      .filter(d => local.has(d.resource_id) && !isNewerThan(local.get(d.resource_id), d.deleted_at))
      .map(d => d.resource_id)
    await dbDeleteMany(store, ids)
  }))

  if (syncTime) await setSyncMeta(key, syncTime)
}

async function _reconcileDue() {
  const last = await getSyncMeta('last_reconcile')
  return !last || Date.now() - new Date(last).getTime() > RECONCILE_INTERVAL_MS
}

async function _reconcile() {
  const { server_time: serverTime, stores } = await api.get('/sync/manifest/')

  await Promise.all(RESOURCES.map(async resource => {
    const entries = stores?.[resource.store]
    if (!entries) return
    const local = new Map((await dbGetAll(resource.store)).map(r => [r.id, r]))
    const onServer = new Set()
    const toFetch = []
    for (const [id, updatedAt] of entries) {
      onServer.add(id)
      const record = local.get(id)
      if (record && isLocalOnly(record)) continue
      if (!record || record.updated_at !== updatedAt) toFetch.push(id)
    }
    const toDelete = [...local.values()]
      .filter(r => !onServer.has(r.id) && !isLocalOnly(r) && !isNewerThan(r, serverTime))
      .map(r => r.id)

    for (let i = 0; i < toFetch.length; i += ID_BATCH) {
      const ids = toFetch.slice(i, i + ID_BATCH).join(',')
      const { items } = await api.getAllWithSyncTime(withParam(resource.path, 'ids', ids))
      await dbPutMany(resource.store, items)
    }
    await dbDeleteMany(resource.store, toDelete)

    if (toFetch.length || toDelete.length) {
      console.info(`[sync] reconciled ${resource.store}: fetched ${toFetch.length}, removed ${toDelete.length}`)
    }
  }))

  await setSyncMeta('last_reconcile', serverTime)
}

export async function getLastSync() {
  return getSyncMeta('last_sync')
}

export function isSyncing() {
  return !!_running
}
