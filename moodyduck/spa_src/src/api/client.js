const BASE = '/api'

function getToken() {
  return localStorage.getItem('authToken')
}

function getHeaders(extra = {}) {
  const h = { 'Content-Type': 'application/json', ...extra }
  const tok = getToken()
  if (tok) h['Authorization'] = `Token ${tok}`
  return h
}

async function request(method, path, body, opts = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: getHeaders(opts.headers),
    body: body != null ? JSON.stringify(body) : undefined,
    signal: opts.signal,
  })
  if (res.status === 401) {
    localStorage.removeItem('authToken')
    window.location.href = '/login'
    return
  }
  if (res.status === 204) return null
  const data = await res.json()
  if (!res.ok) throw Object.assign(new Error('API error'), { data, status: res.status })
  return data
}

export const api = {
  get:    (path, opts)   => request('GET',    path, null, opts),
  post:   (path, body)   => request('POST',   path, body),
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
      const res = await fetch(url, { headers: getHeaders() })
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
