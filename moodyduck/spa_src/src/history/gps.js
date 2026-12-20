// The year's GPS track, decrypted on this device. Only used on private,
// in-app story slides; it never goes onto a shareable card.

import { api } from '@/api/client'
import { decryptECIES } from '@/keystore/userkey'

const EARTH_KM = 6371
const MAX_GAP_MIN = 30      // a longer pause starts a new segment
const MAX_SPEED_KMH = 250   // faster than this between fixes is a GPS jump

function haversineKm(a, b) {
  const toRad = d => (d * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLon = toRad(b.lon - a.lon)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2
  return 2 * EARTH_KM * Math.asin(Math.sqrt(h))
}

async function decryptPoint(privateKey, p) {
  let lat = p.latitude
  let lon = p.longitude
  if (p.encrypted_payload?.v === 2) {
    if (!privateKey) return null
    const f = await decryptECIES(privateKey, p.encrypted_payload)
    lat = f.latitude
    lon = f.longitude
  }
  lat = Number(lat)
  lon = Number(lon)
  if (!isFinite(lat) || !isFinite(lon) || (lat === 0 && lon === 0)) return null
  return { t: new Date(p.t), track: p.track, lat, lon }
}

/**
 * Distance travelled and the path segments for a year. Returns null when
 * there are no usable points. `onProgress(done, total)` reports decryption.
 */
export async function loadYearTrack(ks, year, onProgress = () => {}) {
  const data = await api.get(`/gps/points/?year=${year}`)
  const raw = data?.points ?? []
  if (!raw.length) return null

  const points = []
  const BATCH = 100
  for (let i = 0; i < raw.length; i += BATCH) {
    const chunk = await Promise.all(raw.slice(i, i + BATCH).map(p => decryptPoint(ks.userPrivateKey, p).catch(() => null)))
    for (const p of chunk) if (p) points.push(p)
    onProgress(Math.min(raw.length, i + BATCH), raw.length)
  }
  if (!points.length) return null

  let km = 0
  const segments = []
  const days = new Set()
  let seg = null
  let prev = null
  for (const p of points) {
    days.add(p.t.toDateString())
    const minutes = prev ? (p.t - prev.t) / 60000 : Infinity
    const step = prev ? haversineKm(prev, p) : 0
    const speed = minutes > 0 ? step / (minutes / 60) : Infinity
    const continues = prev && prev.track === p.track && minutes <= MAX_GAP_MIN && speed <= MAX_SPEED_KMH
    if (continues) {
      km += step
      seg.push(p)
    } else {
      seg = [p]
      segments.push(seg)
    }
    prev = p
  }

  // Bounding box of the 2nd–98th percentile, so one far trip does not
  // shrink everything else to a dot.
  const lats = points.map(p => p.lat).sort((a, b) => a - b)
  const lons = points.map(p => p.lon).sort((a, b) => a - b)
  const q = (arr, f) => arr[Math.min(arr.length - 1, Math.max(0, Math.floor(arr.length * f)))]
  const bounds = { minLat: q(lats, 0.02), maxLat: q(lats, 0.98), minLon: q(lons, 0.02), maxLon: q(lons, 0.98) }

  return { km, segments: segments.filter(s => s.length > 1), days: days.size, points: points.length, bounds }
}
