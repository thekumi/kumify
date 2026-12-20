// Year-in-review summary, computed client-side from decrypted records.
// Private activities are always left out: the result is meant to be shared.

import { isPrivateActivity, statusActivityIds } from '@/lib/privacy'

function localDateStr(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function moodId(s) {
  return s.mood_id != null ? Number(s.mood_id) : (s.mood != null ? Number(s.mood) : null)
}

function moodValue(s, moodMap) {
  const mid = moodId(s)
  if (mid == null) return null
  const v = Number(moodMap[mid]?.value)
  return isNaN(v) || v === 0 ? null : v
}

function wordCount(...texts) {
  let n = 0
  for (const t of texts) if (t) n += String(t).split(/\s+/).filter(Boolean).length
  return n
}

// The mood whose value lies closest to `value`, or null.
export function closestMood(value, moods) {
  if (value == null) return null
  let best = null
  for (const m of moods) {
    const v = Number(m.value)
    if (isNaN(v) || v === 0) continue
    if (!best || Math.abs(v - value) < Math.abs(Number(best.value) - value)) best = m
  }
  return best
}

function longestRun(daySet) {
  const days = [...daySet].sort()
  let best = 0
  let run = 0
  let prev = null
  for (const d of days) {
    const cur = new Date(d + 'T12:00:00')
    if (prev && Math.round((cur - prev) / 86400000) === 1) run++
    else run = 1
    if (run > best) best = run
    prev = cur
  }
  return best
}

/**
 * Years that have at least one status or dream, newest first.
 */
export function availableYears(statuses, dreams = []) {
  const years = new Set()
  for (const s of statuses) years.add(new Date(s.timestamp).getFullYear())
  for (const d of dreams) years.add(new Date(d.timestamp).getFullYear())
  return [...years].filter(y => !isNaN(y)).sort((a, b) => b - a)
}

/**
 * @param {object} opts
 * @param {number} opts.year
 * @param {object[]} opts.statuses   decrypted statuses (all years)
 * @param {object[]} opts.dreams     decrypted dreams (all years)
 * @param {object[]} opts.moods      decrypted moods
 * @param {object} opts.activityMap  id -> decrypted activity (with category privacy applied)
 * @param {Date} [opts.now]
 */
export function yearSummary({ year, ...rest }) {
  return periodSummary({ ...rest, year })
}

/** Same as yearSummary, for one calendar month (0-based `month`). */
export function monthSummary({ year, month, ...rest }) {
  return periodSummary({ ...rest, year, month })
}

/** First and last day of a year or month, as local-midnight Dates. */
export function periodBounds(year, month = null) {
  return month == null
    ? { first: new Date(year, 0, 1), last: new Date(year, 11, 31) }
    : { first: new Date(year, month, 1), last: new Date(year, month + 1, 0) }
}

/** Human label: "2026" or "March 2026". */
export function periodLabel(year, month = null) {
  return month == null ? String(year) : `${MONTH_NAMES[month]} ${year}`
}

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

function periodSummary({ year, month = null, statuses, dreams = [], moods, activityMap, now = new Date() }) {
  const { first, last } = periodBounds(year, month)
  const lastEnd = new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1)
  const inPeriod = ts => { const t = new Date(ts); return t >= first && t < lastEnd }
  const yStatuses = statuses.filter(s => inPeriod(s.timestamp))
  const yDreams = dreams.filter(d => inPeriod(d.timestamp))
  const moodMap = Object.fromEntries(moods.map(m => [m.id, m]))

  const start = first
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const isCurrent = today >= first && today <= last
  const end = isCurrent ? today : last
  const daysInRange = Math.round((end - start) / 86400000) + 1

  // Days, streaks, per-day mood
  const loggedDays = new Set()
  const dayMoods = {}
  for (const s of yStatuses) {
    const day = localDateStr(new Date(s.timestamp))
    loggedDays.add(day)
    const v = moodValue(s, moodMap)
    if (v != null) (dayMoods[day] ??= []).push(v)
  }
  const dayAvg = Object.fromEntries(
    Object.entries(dayMoods).map(([d, vs]) => [d, vs.reduce((a, b) => a + b, 0) / vs.length]),
  )

  // Activities (private ones are skipped entirely)
  const counts = {}
  for (const s of yStatuses) {
    for (const id of new Set(statusActivityIds(s))) {
      const a = activityMap[id]
      if (!a || isPrivateActivity(a)) continue
      counts[id] = (counts[id] || 0) + 1
    }
  }
  const ranked = Object.entries(counts)
    .sort(([, a], [, b]) => b - a)
    .map(([id, count]) => ({ id: Number(id), name: activityMap[id]?.name ?? '?', icon: activityMap[id]?.icon || 'ph ph-star', color: activityMap[id]?.color || null, count }))
  const topActivities = ranked.slice(0, 5)
  const rest = ranked.slice(5)

  // Mood
  const allVals = Object.values(dayMoods).flat()
  const avgMood = allVals.length ? allVals.reduce((a, b) => a + b, 0) / allVals.length : null
  const moodCounts = {}
  for (const s of yStatuses) {
    const mid = moodId(s)
    if (mid != null && moodMap[mid]) moodCounts[mid] = (moodCounts[mid] || 0) + 1
  }
  const [topMoodId] = Object.entries(moodCounts).sort(([, a], [, b]) => b - a)[0] ?? []

  // Best month by average mood (needs a handful of entries to count)
  const monthVals = Array.from({ length: 12 }, () => [])
  for (const [day, v] of Object.entries(dayAvg)) monthVals[Number(day.slice(5, 7)) - 1].push(v)
  let bestMonth = null
  monthVals.forEach((vs, i) => {
    if (month != null || vs.length < 5) return
    const avg = vs.reduce((a, b) => a + b, 0) / vs.length
    if (!bestMonth || avg > bestMonth.avg) bestMonth = { month: i, avg }
  })

  // Media + words. Photo candidates skip entries that carry a private
  // activity: a photo from such an entry is likely private too, even when
  // the attachment itself is not flagged.
  let media = 0
  let words = 0
  const photoCandidates = []
  const addCandidates = (rec, kind, moodVal) => {
    for (const att of rec.attachments ?? []) {
      photoCandidates.push({ attachment: att, timestamp: rec.timestamp, mood: moodVal, kind })
    }
  }
  for (const s of yStatuses) {
    media += (s.attachments ?? []).length
    words += wordCount(s.title, s.text)
    const hasPrivate = statusActivityIds(s).some(id => isPrivateActivity(activityMap[id]))
    if (!hasPrivate) addCandidates(s, 'status', moodValue(s, moodMap))
  }
  for (const d of yDreams) {
    media += (d.attachments ?? []).length
    words += wordCount(d.title, d.content)
    addCandidates(d, 'dream', moodValue(d, moodMap))
  }

  // Mood breakdown: entries per mood, best mood first
  const moodBreakdown = Object.entries(moodCounts)
    .map(([id, count]) => ({ mood: moodMap[id], count }))
    .sort((a, b) => (Number(b.mood.value) || 0) - (Number(a.mood.value) || 0))

  // Fun facts
  const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
  const wd = Array.from({ length: 7 }, () => [])
  for (const [day, v] of Object.entries(dayAvg)) wd[new Date(day + 'T12:00:00').getDay()].push(v)
  let happiestWeekday = null
  wd.forEach((vs, i) => {
    if (vs.length < (month != null ? 2 : 4)) return
    const avg = vs.reduce((a, b) => a + b, 0) / vs.length
    if (!happiestWeekday || avg > happiestWeekday.avg) happiestWeekday = { name: WEEKDAYS[i], avg }
  })

  const TIMES = [
    { name: 'night owl', icon: 'ph ph-moon-stars' },
    { name: 'early bird', icon: 'ph ph-sun-horizon' },
    { name: 'afternoon logger', icon: 'ph ph-sun' },
    { name: 'evening reflector', icon: 'ph ph-moon' },
  ]
  const timeCounts = [0, 0, 0, 0]
  const perDay = {}
  for (const s of yStatuses) {
    const t = new Date(s.timestamp)
    const h = t.getHours()
    timeCounts[h < 5 ? 0 : h < 12 ? 1 : h < 18 ? 2 : 3]++
    const key = localDateStr(t)
    perDay[key] = (perDay[key] || 0) + 1
  }
  const favouriteTime = yStatuses.length ? TIMES[timeCounts.indexOf(Math.max(...timeCounts))] : null
  const [busiestKey, busiestCount] = Object.entries(perDay).sort(([, a], [, b]) => b - a)[0] ?? []
  const busiestDay = busiestCount > 1 ? { date: new Date(busiestKey + 'T12:00:00'), count: busiestCount } : null

  return {
    year,
    month,
    label: periodLabel(year, month),
    start,
    end,
    isCurrent,
    daysInRange,
    daysLogged: loggedDays.size,
    entries: yStatuses.length,
    dreams: yDreams.length,
    longestStreak: longestRun(loggedDays),
    topActivities,
    moreActivities: { kinds: rest.length, count: rest.reduce((a, r) => a + r.count, 0) },
    media,
    words,
    avgMood,
    overallMood: closestMood(avgMood, moods),
    topMood: topMoodId != null ? { ...moodMap[topMoodId], count: moodCounts[topMoodId] } : null,
    bestMonth,
    dayMoodValues: dayAvg,
    moodRange: moodValueRange(moods),
    dayMoodColors: Object.fromEntries(
      Object.entries(dayAvg).map(([d, v]) => [d, closestMood(v, moods)?.color || null]),
    ),
    loggedDays,
    moodBreakdown,
    happiestWeekday,
    favouriteTime,
    busiestDay,
    photoCandidates,
  }
}

/**
 * Default photos for the collage: the year is cut into `count` equal stretches
 * and from each one the photo from the happiest entry is taken (newest on a
 * tie), so the picks spread across the year rather than clustering. Expects
 * candidates already narrowed to non-private images.
 */
export function pickPhotos(candidates, count = 4) {
  if (!candidates.length) return []
  const sorted = [...candidates].sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp))
  const n = Math.min(count, sorted.length)
  const picks = []
  for (let i = 0; i < n; i++) {
    const slice = sorted.slice(Math.floor(i * sorted.length / n), Math.floor((i + 1) * sorted.length / n))
    const best = slice.reduce((a, b) => ((b.mood ?? -Infinity) >= (a.mood ?? -Infinity) ? b : a))
    picks.push(best)
  }
  return picks
}

// The year worth reviewing right now: last year during January, else this one.
export function reviewYear(now = new Date()) {
  return now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear()
}

// Year-in-review season: December and January.
export function isReviewSeason(now = new Date()) {
  return now.getMonth() === 11 || now.getMonth() === 0
}

function moodValueRange(moods) {
  const vals = moods.map(m => Number(m.value)).filter(v => !isNaN(v) && v !== 0)
  return vals.length ? { min: Math.min(...vals), max: Math.max(...vals) } : { min: 0, max: 1 }
}
