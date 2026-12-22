// The year's GPS track, decrypted on this device. Only used on private,
// in-app story slides; it never goes onto a shareable card.

import { api } from '@/api/client'
import { decryptGPSPoints, segmentTrack } from '@/lib/gps'

/**
 * Distance travelled and the path segments for a year. Returns null when
 * there are no usable points. `onProgress(done, total)` reports decryption.
 */
export async function loadYearTrack(ks, year, onProgress = () => {}) {
  const data = await api.get(`/gps/points/?year=${year}`)
  const raw = data?.points ?? []
  if (!raw.length) return null

  const points = await decryptGPSPoints(ks.userPrivateKey, raw, onProgress)
  if (!points.length) return null

  const days = new Set(points.map(p => p.t.toDateString()))
  const { km, segments } = segmentTrack(points)

  // Bounding box of the 2nd–98th percentile, so one far trip does not
  // shrink everything else to a dot.
  const lats = points.map(p => p.lat).sort((a, b) => a - b)
  const lons = points.map(p => p.lon).sort((a, b) => a - b)
  const q = (arr, f) => arr[Math.min(arr.length - 1, Math.max(0, Math.floor(arr.length * f)))]
  const bounds = { minLat: q(lats, 0.02), maxLat: q(lats, 0.98), minLon: q(lons, 0.02), maxLon: q(lons, 0.98) }

  return { km, segments: segments.filter(s => s.length > 1), days: days.size, points: points.length, bounds }
}
