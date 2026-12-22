// GPS points: decryption on this device, distances and route segments.
// Shared by the GPS tracks views and the year in review.

import { decryptECIES } from '@/keystore/userkey'

const EARTH_KM = 6371
export const MAX_GAP_MIN = 30      // a longer pause starts a new segment
export const MAX_SPEED_KMH = 250   // faster than this between fixes is a GPS jump

export function haversineKm(a, b) {
  const toRad = d => (d * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLon = toRad(b.lon - a.lon)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2
  return 2 * EARTH_KM * Math.asin(Math.sqrt(h))
}

function num(value) {
  if (value === null || value === undefined || value === '') return null
  const n = Number(value)
  return isFinite(n) ? n : null
}

/**
 * A point from the API, decrypted: { id, t, track, lat, lon, alt, speed,
 * bearing, battery, accuracy, satellites }. Null when it has no usable
 * position or cannot be decrypted with `privateKey`.
 */
export async function decryptGPSPoint(privateKey, p) {
  let f = { latitude: p.latitude, longitude: p.longitude }
  if (p.encrypted_payload?.v === 2) {
    if (!privateKey) return null
    f = await decryptECIES(privateKey, p.encrypted_payload)
  }
  const lat = num(f.latitude)
  const lon = num(f.longitude)
  if (lat === null || lon === null || (lat === 0 && lon === 0)) return null
  return {
    id: p.id,
    t: new Date(p.t),
    track: p.track,
    lat,
    lon,
    alt: num(f.altitude),
    speed: num(f.speed),
    bearing: num(f.bearing),
    battery: num(p.battery),
    accuracy: num(p.accuracy),
    satellites: num(p.satellites),
  }
}

/** Decrypts in batches, reporting `onProgress(done, total)`; drops unusable points. */
export async function decryptGPSPoints(privateKey, raw, onProgress = () => {}) {
  const points = []
  const BATCH = 100
  for (let i = 0; i < raw.length; i += BATCH) {
    const chunk = await Promise.all(raw.slice(i, i + BATCH).map(p => decryptGPSPoint(privateKey, p).catch(() => null)))
    for (const p of chunk) if (p) points.push(p)
    onProgress(Math.min(raw.length, i + BATCH), raw.length)
  }
  return points
}

/**
 * Splits time-ordered points into segments at long pauses, track changes and
 * GPS jumps. Returns { km, segments }, where km only counts steps inside a
 * segment. Single-point segments are kept, so a lone fix still shows.
 */
export function segmentTrack(points) {
  let km = 0
  const segments = []
  let seg = null
  let prev = null
  for (const p of points) {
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
  return { km, segments }
}

/** "14:05" for today, else "3 Dec 2026". */
export function formatWhen(iso) {
  const d = new Date(iso)
  const today = new Date().toDateString() === d.toDateString()
  return today
    ? d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

/** Midnight (local time) of the day containing `date`, and of the next day. */
export function dayRange(date) {
  const from = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  const to = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1)
  return { from, to }
}
