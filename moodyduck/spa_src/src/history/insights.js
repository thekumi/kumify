// Deeper year-in-review insights, computed client-side from decrypted records.
// Everything that could end up on a shareable card skips private activities
// and private habits; the "private" helpers at the bottom (words, people,
// CBT, health) are only ever shown in-app.

import { isPrivateActivity, isPrivateHabit, statusActivityIds } from '@/lib/privacy'
import { closestMood, periodBounds } from './yearReview'

const DAY = 86400000

function localDateStr(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function avg(vs) {
  return vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null
}

function moodValue(rec, moodMap) {
  const mid = rec.mood_id != null ? Number(rec.mood_id) : (rec.mood != null ? Number(rec.mood) : null)
  if (mid == null) return null
  const v = Number(moodMap[mid]?.value)
  return isNaN(v) || v === 0 ? null : v
}

function inRange(items, first, last, getTs = i => i.timestamp) {
  const lastEnd = new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1)
  return items.filter(i => { const t = new Date(getTs(i)); return t >= first && t < lastEnd })
}

function activityInfo(a) {
  return { id: a.id, name: a.name ?? '?', icon: a.icon || 'ph ph-star', color: a.color || null }
}

// Per day: average mood and the set of (non-private) activities logged.
function dayTable(statuses, moodMap, activityMap) {
  const days = {}
  for (const s of statuses) {
    const key = localDateStr(new Date(s.timestamp))
    const d = (days[key] ??= { moods: [], acts: new Set() })
    const v = moodValue(s, moodMap)
    if (v != null) d.moods.push(v)
    for (const id of statusActivityIds(s)) {
      const a = activityMap[id]
      if (a && !isPrivateActivity(a)) d.acts.add(Number(id))
    }
  }
  for (const d of Object.values(days)) d.mood = avg(d.moods)
  return days
}

/**
 * How mood differs on days with vs. without each activity. Only activities
 * with at least `minDays` days on both sides count, so a single great day
 * cannot crown an activity. This is association, not cause.
 */
export function moodLift({ statuses, moods, activityMap, year, month = null, minDays = 8 }) {
  const { first, last } = periodBounds(year, month)
  const moodMap = Object.fromEntries(moods.map(m => [m.id, m]))
  const days = Object.values(dayTable(inRange(statuses, first, last), moodMap, activityMap)).filter(d => d.mood != null)
  if (days.length < minDays * 2) return { lifts: [], dips: [], days: days.length }

  const ids = new Set(days.flatMap(d => [...d.acts]))
  const rows = []
  for (const id of ids) {
    const withA = days.filter(d => d.acts.has(id)).map(d => d.mood)
    const without = days.filter(d => !d.acts.has(id)).map(d => d.mood)
    if (withA.length < minDays || without.length < minDays) continue
    rows.push({ ...activityInfo(activityMap[id]), delta: avg(withA) - avg(without), daysWith: withA.length })
  }
  rows.sort((a, b) => b.delta - a.delta)
  const { min, max } = moodRangeOf(moods)
  const meaningful = (max - min) * 0.04 // ignore differences under 4% of the scale
  return {
    lifts: rows.filter(r => r.delta > meaningful).slice(0, 5),
    dips: rows.filter(r => r.delta < -meaningful).reverse().slice(0, 3),
    days: days.length,
    scale: max - min,
  }
}

function moodRangeOf(moods) {
  const vals = moods.map(m => Number(m.value)).filter(v => !isNaN(v) && v !== 0)
  return vals.length ? { min: Math.min(...vals), max: Math.max(...vals) } : { min: 0, max: 1 }
}

/**
 * The first three months of the year against the last three (up to today):
 * mood, how much was logged, and which activity rose or faded the most.
 */
export function thenVsNow({ statuses, moods, activityMap, year, now = new Date() }) {
  const yearEnd = new Date(year, 11, 31)
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const endDay = today < yearEnd ? today : yearEnd
  const lastMonth = endDay.getMonth()
  if (lastMonth < 5) return null // not enough year yet for two separate stretches

  const thenRange = { first: new Date(year, 0, 1), last: new Date(year, 3, 0), label: 'Jan – Mar' }
  const nowFirst = new Date(year, lastMonth - 2, 1)
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  const nowRange = { first: nowFirst, last: endDay, label: `${MONTHS[lastMonth - 2]} – ${MONTHS[lastMonth]}` }

  const moodMap = Object.fromEntries(moods.map(m => [m.id, m]))
  const side = ({ first, last, label }) => {
    const st = inRange(statuses, first, last)
    const days = dayTable(st, moodMap, activityMap)
    const counts = {}
    for (const d of Object.values(days)) for (const id of d.acts) counts[id] = (counts[id] || 0) + 1
    const span = Math.round((last - first) / DAY) + 1
    const m = avg(Object.values(days).map(d => d.mood).filter(v => v != null))
    return { label, entries: st.length, daysLogged: Object.keys(days).length, span, avgMood: m, mood: closestMood(m, moods), counts }
  }
  const a = side(thenRange)
  const b = side(nowRange)
  if (!a.daysLogged || !b.daysLogged) return null

  // Normalise by days logged so a quieter stretch does not read as "faded"
  const rate = (side, id) => (side.counts[id] || 0) / side.daysLogged
  const ids = new Set([...Object.keys(a.counts), ...Object.keys(b.counts)].map(Number))
  let pickedUp = null
  let faded = null
  for (const id of ids) {
    const change = rate(b, id) - rate(a, id)
    const info = { ...activityInfo(activityMap[id]), then: a.counts[id] || 0, now: b.counts[id] || 0, change }
    if ((b.counts[id] || 0) >= 4 && change > 0.08 && (!pickedUp || change > pickedUp.change)) pickedUp = info
    if ((a.counts[id] || 0) >= 4 && change < -0.08 && (!faded || change < faded.change)) faded = info
  }
  return { then: a, now: b, pickedUp, faded, moodChange: a.avgMood != null && b.avgMood != null ? b.avgMood - a.avgMood : null }
}

/**
 * Per-habit numbers for the period. Positive habits: days done and how that
 * compares with the goal. Habits to avoid: clean days and the longest clean
 * run. Private habits are left out.
 */
export function habitStats({ habits, statuses, activityMap, year, month = null, now = new Date() }) {
  const { first, last } = periodBounds(year, month)
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const end = today < last ? today : last
  const totalDays = Math.max(1, Math.round((end - first) / DAY) + 1)
  const st = inRange(statuses, first, end)

  const daysByActivity = {}
  for (const s of st) {
    const key = localDateStr(new Date(s.timestamp))
    for (const id of statusActivityIds(s)) (daysByActivity[Number(id)] ??= new Set()).add(key)
  }

  const out = []
  for (const h of habits) {
    if (isPrivateHabit(h, activityMap)) continue
    const a = activityMap[Number(h.activity_id)]
    if (!a) continue
    const done = daysByActivity[Number(h.activity_id)] ?? new Set()
    const base = { ...activityInfo(a), id: h.id, activityId: a.id, name: a.name ?? h.name ?? '?' }
    if (h.negative) {
      let longest = 0
      let run = 0
      for (let i = 0; i < totalDays; i++) {
        const key = localDateStr(new Date(first.getFullYear(), first.getMonth(), first.getDate() + i))
        run = done.has(key) ? 0 : run + 1
        longest = Math.max(longest, run)
      }
      out.push({ ...base, negative: true, cleanDays: totalDays - done.size, totalDays, longestClean: longest, rate: (totalDays - done.size) / totalDays })
    } else {
      const g = h.goal
      let expected = totalDays
      if (g?.period === 'daily') expected = totalDays * (g.target_count || 1)
      else if (g?.period === 'weekly') expected = (totalDays / 7) * (g.target_count || 1)
      else if (g?.period === 'monthly') expected = (totalDays / 30.4) * (g.target_count || 1)
      expected = Math.max(1, Math.round(expected))
      if (!done.size) continue
      out.push({ ...base, negative: false, days: done.size, expected, totalDays, rate: Math.min(1, done.size / expected), goal: g ?? null })
    }
  }
  return out.sort((x, y) => y.rate - x.rate)
}

const STOPWORDS = new Set((
  // English
  'the and for are but not you all any can had her was one our out day get has him his how man new now old see two way who boy did its let put say she too use that with have this will your from they know want been good much some time very when come here just like long make many more only over such take than them well were what into also then there their these would about which could other after first never being every going today really still back felt feel feeling went thing things because while though again didn yesterday tomorrow little bit lot pretty quite maybe should doesn isn wasn don can\'t won\'t i\'m it\'s don\'t'
  // German
  + ' und der die das den dem des ein eine einen einem einer eines ich du er sie es wir ihr mit von auf für ist nicht sich auch noch nur wie aber als bei nach wenn dann schon sehr mal hat habe hatte war waren wird werden kann können mehr heute gestern morgen etwas immer wieder doch ganz viel gut bin bist sind dass weil oder zum zur über unter durch gegen ohne einfach eigentlich irgendwie wirklich jetzt also alles diese dieser dieses was man mich mir dich dir uns euch ihm ihn ihnen meine mein meinen meinem meiner dein deine sein seine ihre unser'
).split(' '))

/** Most used words in entries and dreams (in-app only). */
export function topWords({ statuses, dreams = [], year, month = null, limit = 40 }) {
  const { first, last } = periodBounds(year, month)
  const counts = {}
  const add = text => {
    if (!text) return
    for (const raw of String(text).toLowerCase().match(/[\p{L}][\p{L}'’-]*/gu) ?? []) {
      const w = raw.replace(/['’-]+$/, '')
      if (w.length < 3 || STOPWORDS.has(w)) continue
      counts[w] = (counts[w] || 0) + 1
    }
  }
  for (const s of inRange(statuses, first, last)) { add(s.title); add(s.text) }
  for (const d of inRange(dreams, first, last)) { add(d.title); add(d.content) }
  return Object.entries(counts)
    .filter(([, c]) => c > 1)
    .sort(([, a], [, b]) => b - a)
    .slice(0, limit)
    .map(([word, count]) => ({ word, count }))
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** People whose name or nickname shows up in entry text (in-app only). */
export function peopleMentions({ people, statuses, dreams = [], year, month = null, limit = 5 }) {
  const { first, last } = periodBounds(year, month)
  const texts = [
    ...inRange(statuses, first, last).map(s => `${s.title ?? ''} ${s.text ?? ''}`),
    ...inRange(dreams, first, last).map(d => `${d.title ?? ''} ${d.content ?? ''}`),
  ].filter(t => t.trim())
  const out = []
  for (const p of people) {
    const names = [p.nickname, p.name, p.name?.split(/\s+/)[0]]
      .filter(n => n && n.trim().length >= 2)
      .map(n => n.trim())
    if (!names.length) continue
    const re = new RegExp(`(^|[^\\p{L}])(${[...new Set(names)].map(escapeRegExp).join('|')})(?=$|[^\\p{L}])`, 'iu')
    const n = texts.filter(t => re.test(t)).length
    if (n) out.push({ id: p.id, name: p.nickname || p.name, entries: n })
  }
  return out.sort((a, b) => b.entries - a.entries).slice(0, limit)
}

/**
 * Thought records worked on in the period. They carry no date of their own,
 * so the last-edited time stands in for it.
 */
export function cbtStats({ records, year, month = null }) {
  const { first, last } = periodBounds(year, month)
  const inP = inRange(records.filter(r => r.updated_at), first, last, r => r.updated_at)
  return { total: inP.length, complete: inP.filter(r => r.complete).length }
}

/** First vs. last value per health parameter logged at least three times. */
export function healthTrends({ logs, year, month = null }) {
  const { first, last } = periodBounds(year, month)
  const series = {}
  for (const log of inRange(logs, first, last, l => l.recorded_at)) {
    for (const r of log.records ?? []) {
      const v = parseFloat(r.value)
      const pid = r.parameter?.id
      if (pid == null || isNaN(v)) continue
      const s = (series[pid] ??= { name: r.parameter.name ?? '?', unit: r.parameter.unit ?? '', points: [] })
      s.points.push({ t: new Date(log.recorded_at), v })
    }
  }
  return Object.values(series)
    .filter(s => s.points.length >= 3)
    .map(s => {
      s.points.sort((a, b) => a.t - b.t)
      const vals = s.points.map(p => p.v)
      return {
        name: s.name, unit: s.unit, count: vals.length,
        first: vals[0], last: vals.at(-1), min: Math.min(...vals), max: Math.max(...vals), avg: avg(vals),
        points: s.points,
      }
    })
    .sort((a, b) => b.count - a.count)
}

/** Dreams in the period: counts, themes, and dream mood against day mood. */
export function dreamStats({ dreams, statuses, moods, themes = [], year, month = null }) {
  const { first, last } = periodBounds(year, month)
  const ds = inRange(dreams, first, last)
  if (!ds.length) return null
  const moodMap = Object.fromEntries(moods.map(m => [m.id, m]))
  const themeNames = Object.fromEntries(themes.map(t => [t.id, t]))
  const themeCounts = {}
  for (const d of ds) {
    for (const t of d.themes ?? d.theme_ids ?? []) {
      const id = typeof t === 'object' ? t.id : t
      themeCounts[id] = (themeCounts[id] || 0) + 1
    }
  }
  const topThemes = Object.entries(themeCounts)
    .map(([id, count]) => ({ name: themeNames[id]?.name ?? null, icon: themeNames[id]?.icon || 'ph ph-moon', count }))
    .filter(t => t.name)
    .sort((a, b) => b.count - a.count)
    .slice(0, 4)
  const dreamMood = avg(ds.map(d => moodValue(d, moodMap)).filter(v => v != null))
  const dayMood = avg(inRange(statuses, first, last).map(s => moodValue(s, moodMap)).filter(v => v != null))
  const words = ds.map(d => String(d.content ?? '').split(/\s+/).filter(Boolean).length)
  const longest = words.length ? Math.max(...words) : 0
  const months = new Array(12).fill(0)
  for (const d of ds) months[new Date(d.timestamp).getMonth()]++
  return {
    count: ds.length,
    lucid: ds.filter(d => d.lucid).length,
    naps: ds.filter(d => Number(d.type) === 2).length,
    daydreams: ds.filter(d => Number(d.type) === 1).length,
    topThemes,
    dreamMood: closestMood(dreamMood, moods),
    dayMood: closestMood(dayMood, moods),
    moodGap: dreamMood != null && dayMood != null ? dreamMood - dayMood : null,
    longestWords: longest,
    perMonth: months,
  }
}

function longestRun(keys) {
  const days = [...keys].sort()
  let best = 0
  let run = 0
  let prev = null
  for (const d of days) {
    const cur = new Date(d + 'T12:00:00')
    run = prev && Math.round((cur - prev) / DAY) === 1 ? run + 1 : 1
    best = Math.max(best, run)
    prev = cur
  }
  return best
}

/**
 * Records this year set against every earlier year. Returns badges only for
 * things that are actually a first or a best, so a quiet year gets few.
 */
export function personalBests({ statuses, moods, activityMap, year, now = new Date() }) {
  const moodMap = Object.fromEntries(moods.map(m => [m.id, m]))
  const byYear = {}
  const firstUse = {}
  for (const s of statuses) {
    const t = new Date(s.timestamp)
    const y = t.getFullYear()
    const key = localDateStr(t)
    const Y = (byYear[y] ??= { days: new Set(), entries: 0, moods: [], months: {} })
    Y.days.add(key)
    Y.entries++
    const v = moodValue(s, moodMap)
    if (v != null) {
      Y.moods.push(v)
      ;(Y.months[t.getMonth()] ??= []).push(v)
    }
    for (const id of statusActivityIds(s)) {
      const a = activityMap[id]
      if (!a || isPrivateActivity(a)) continue
      if (!firstUse[id] || t < firstUse[id]) firstUse[id] = t
    }
  }
  const cur = byYear[year]
  if (!cur) return []
  const earlier = Object.entries(byYear).filter(([y]) => Number(y) < year).map(([, v]) => v)
  const badges = []

  const yearDays = Math.round((Math.min(new Date(year, 11, 31), new Date(now.getFullYear(), now.getMonth(), now.getDate())) - new Date(year, 0, 1)) / DAY) + 1
  if (cur.days.size >= yearDays && yearDays >= 28) {
    badges.push({ icon: 'ph ph-crown', title: 'Every single day', detail: `You logged all ${yearDays} days` })
  }
  const streak = longestRun(cur.days)
  const allTimeBefore = Math.max(0, ...earlier.map(y => longestRun(y.days)))
  if (earlier.length && streak > allTimeBefore && streak >= 7) {
    badges.push({ icon: 'ph ph-flame', title: 'Longest streak ever', detail: `${streak} days, beating ${allTimeBefore}` })
  }
  const mostBefore = Math.max(0, ...earlier.map(y => y.entries))
  if (earlier.length && cur.entries > mostBefore) {
    badges.push({ icon: 'ph ph-notebook', title: 'Most entries in a year', detail: `${cur.entries} entries, up from ${mostBefore}` })
  }
  const yearAvg = y => (y.moods.length >= 30 ? avg(y.moods) : null)
  const before = earlier.map(yearAvg).filter(v => v != null)
  if (before.length && yearAvg(cur) != null && yearAvg(cur) > Math.max(...before)) {
    badges.push({ icon: 'ph ph-sun', title: 'Happiest year yet', detail: `Your best average mood of ${before.length + 1} years` })
  }
  // Best month across all years
  let best = null
  for (const [y, Y] of Object.entries(byYear)) {
    for (const [m, vs] of Object.entries(Y.months)) {
      if (vs.length < 5) continue
      const a = avg(vs)
      if (!best || a > best.avg) best = { year: Number(y), month: Number(m), avg: a }
    }
  }
  if (earlier.length && best?.year === year) {
    const name = new Date(year, best.month, 1).toLocaleString('en', { month: 'long' })
    badges.push({ icon: 'ph ph-trophy', title: 'Best month ever', detail: `${name} ${year}` })
  }
  const newOnes = Object.entries(firstUse).filter(([, t]) => t.getFullYear() === year).map(([id]) => activityMap[id]?.name).filter(Boolean)
  if (earlier.length && newOnes.length) {
    badges.push({ icon: 'ph ph-plant', title: `${newOnes.length} new ${newOnes.length === 1 ? 'activity' : 'activities'}`, detail: newOnes.slice(0, 3).join(', ') + (newOnes.length > 3 ? '…' : '') })
  }
  if (!earlier.length && cur.days.size >= 30) {
    badges.push({ icon: 'ph ph-egg-crack', title: 'Your first year', detail: `${cur.days.size} days logged to start with` })
  }
  return badges
}
