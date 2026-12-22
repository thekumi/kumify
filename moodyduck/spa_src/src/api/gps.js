import { api } from './client'

export const getGPSConfig  = ()               => api.get('/gps/config/')

export const getTracks     = ()               => api.get('/gps/tracks/')
export const getTrack      = (id)             => api.get(`/gps/tracks/${id}/`)
export const createTrack   = (d)              => api.post('/gps/tracks/', d)
export const updateTrack   = (id, d)          => api.patch(`/gps/tracks/${id}/`, d)
export const deleteTrack   = (id)             => api.delete(`/gps/tracks/${id}/`)

export const getTokens     = (trackId)        => api.get(`/gps/tracks/${trackId}/tokens/`)
export const createToken   = (trackId, d)     => api.post(`/gps/tracks/${trackId}/tokens/`, d)
export const updateToken   = (trackId, id, d) => api.patch(`/gps/tracks/${trackId}/tokens/${id}/`, d)
export const deleteToken   = (trackId, id)    => api.delete(`/gps/tracks/${trackId}/tokens/${id}/`)

/** Encrypted points of a track with from <= t < to (Date objects). */
export function getTrackPoints(trackId, from, to) {
  const q = new URLSearchParams({ from: from.toISOString(), to: to.toISOString() })
  return api.get(`/gps/tracks/${trackId}/points/?${q}`)
}

/**
 * The URL a logger app sends points to. GPSLogger for Android fills in the
 * %-placeholders ("Log to custom URL"); other apps can use the same names.
 */
export function loggerUrl(trackId, token) {
  return `${window.location.origin}/gpslog/${trackId}/${token}/`
}

export const LOGGER_QUERY =
  '?lat=%LAT&lon=%LON&alt=%ALT&spd=%SPD&dir=%DIR&acc=%ACC&batt=%BATT&sat=%SAT&tst=%TIMESTAMP'
