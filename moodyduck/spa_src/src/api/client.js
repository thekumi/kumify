const BASE = '/api'

// A request the network never answers (flaky mobile data, a server only
// reachable over VPN) would otherwise hang until the OS gives up, which can
// take minutes. Past this, treat the server as unreachable.
export const REQUEST_TIMEOUT_MS = 15000

const GATEWAY_STATUSES = new Set([502, 503, 504])

// True when the server could not be reached, as opposed to it answering with
// an error: no connection, a timeout, or a proxy reporting the backend down.
// Callers use this to fall back to the offline queue and local data.
export function isNetworkError(e) {
  if (e instanceof TypeError) return true
  if (e?.name === 'AbortError' || e?.name === 'TimeoutError') return true
  return GATEWAY_STATUSES.has(e?.status)
}

// Sent with every create and reused by the offline queue's retries, so a
// create that reached the server before the client gave up on it is not
// applied twice: the server answers a repeated key with the original record.
export function idempotencyHeaders(key) {
  return { headers: { 'Idempotency-Key': key } }
}

async function readJson(res) {
  try {
    return await res.json()
  } catch {
    return null
  }
}

function getToken() {
  return localStorage.getItem('authToken')
}

function getHeaders(extra = {}) {
  const h = { 'Content-Type': 'application/json', ...extra }
  const tok = getToken()
  if (tok) h['Authorization'] = `Token ${tok}`
  return h
}

// Downloads an uploaded file. Same-origin media is served only to its owner,
// so the token goes along; other origins (signed S3 URLs) never get it.
export function fetchMedia(url) {
  const tok = getToken()
  const sameOrigin = new URL(url, window.location.href).origin === window.location.origin
  return fetch(url, tok && sameOrigin ? { headers: { Authorization: `Token ${tok}` } } : {})
}

// A blob: URL for an unencrypted attachment, for <img> and links that cannot
// send the token themselves. The caller revokes it.
export async function mediaObjectUrl(url, type) {
  const res = await fetchMedia(url)
  if (!res.ok) throw new Error(`Download failed (${res.status})`)
  const blob = await res.blob()
  return URL.createObjectURL(type ? new Blob([blob], { type }) : blob)
}

async function request(method, path, body, opts = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: getHeaders(opts.headers),
    body: body != null ? JSON.stringify(body) : undefined,
    signal: opts.signal ?? AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })
  if (res.status === 401) {
    localStorage.removeItem('authToken')
    window.location.href = '/login'
    return
  }
  if (res.status === 204) return null
  if (!res.ok) throw Object.assign(new Error('API error'), { data: await readJson(res), status: res.status })
  return res.json()
}

export const api = {
  get:    (path, opts)   => request('GET',    path, null, opts),
  post:   (path, body, opts) => request('POST', path, body, opts),
  patch:  (path, body)   => request('PATCH',  path, body),
  put:    (path, body)   => request('PUT',    path, body),
  delete: (path)         => request('DELETE', path),

  async getAll(path) {
    return (await api.getAllWithSyncTime(path)).items
  },

  // Like getAll, but also returns the server's X-Sync-Time from the first
  // page: the server clock reading taken before the query ran, used as the
  // next incremental sync cursor.
  async getAllWithSyncTime(path) {
    const items = []
    let syncTime = null
    let url = `${BASE}${path}`
    while (url) {
      const res = await fetch(url, { headers: getHeaders(), signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) })
      if (!res.ok) throw Object.assign(new Error('API error'), { status: res.status })
      if (syncTime === null) syncTime = res.headers.get('X-Sync-Time')
      const data = await res.json()
      if (Array.isArray(data)) { items.push(...data); break }
      items.push(...(data.results ?? []))
      // Use only the path+query to avoid mixed-content issues with absolute next URLs.
      url = data.next ? new URL(data.next, window.location.origin).pathname + new URL(data.next, window.location.origin).search : null
    }
    return { items, syncTime }
  },
}
