// "Year vs year": last year's summary next to this one.

import {
  CARD_W, CARD_H, SANS, INK, MUTED, fmtNum,
  fitText, roundRect, brandLine, spaced,
} from './common'

const BG = '#fafaf9'
const ACCENT = '#36694c'
const DOWN = '#c05530'
const LINE = '#e7e5e4'

function rowsFor(a, b) {
  const num = (label, f, suffix = '') => ({ label, a: f(a), b: f(b), fmt: v => fmtNum(v) + suffix, numeric: true })
  const rows = [
    num('Days logged', s => s.daysLogged),
    num('Entries', s => s.entries),
    num('Longest streak', s => s.longestStreak, ' d'),
    num('Words written', s => s.words),
  ]
  if (a.dreams || b.dreams) rows.push(num('Dreams', s => s.dreams))
  if (a.media || b.media) rows.push(num('Photos & media', s => s.media))
  rows.push({ label: 'Overall mood', a: a.overallMood?.name ?? '—', b: b.overallMood?.name ?? '—', avgA: a.avgMood, avgB: b.avgMood })
  rows.push({ label: 'Top activity', a: a.topActivities[0]?.name ?? '—', b: b.topActivities[0]?.name ?? '—' })
  return rows
}

export function drawCompareCard(canvas, prev, cur) {
  canvas.width = CARD_W
  canvas.height = CARD_H
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = BG
  ctx.fillRect(0, 0, CARD_W, CARD_H)

  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'center'
  ctx.fillStyle = MUTED
  ctx.font = `600 30px ${SANS}`
  spaced(ctx, 'YEAR OVER YEAR', CARD_W / 2, 190, 7, 'center')
  ctx.font = `800 120px ${SANS}`
  ctx.fillStyle = '#a8a29e'
  ctx.textAlign = 'right'
  ctx.fillText(String(prev.year), CARD_W / 2 - 70, 340)
  ctx.fillStyle = INK
  ctx.textAlign = 'left'
  ctx.fillText(String(cur.year), CARD_W / 2 + 70, 340)
  ctx.fillStyle = ACCENT
  ctx.textAlign = 'center'
  ctx.font = `800 80px ${SANS}`
  ctx.fillText('→', CARD_W / 2, 325)

  const left = 90
  const right = CARD_W - 90
  const colA = 640
  const colB = right
  let y = 470
  const ROW = (CARD_H - 260 - y) / rowsFor(prev, cur).length
  for (const r of rowsFor(prev, cur)) {
    ctx.strokeStyle = LINE
    ctx.lineWidth = 2
    ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(right, y); ctx.stroke()
    const mid = y + ROW / 2 + 14
    ctx.fillStyle = MUTED
    ctx.textAlign = 'left'
    ctx.font = `500 34px ${SANS}`
    ctx.fillText(r.label, left, mid)

    const fa = r.fmt ? r.fmt(r.a) : r.a
    const fb = r.fmt ? r.fmt(r.b) : r.b
    ctx.textAlign = 'right'
    ctx.fillStyle = '#a8a29e'
    ctx.font = `600 38px ${SANS}`
    ctx.fillText(fitText(ctx, String(fa), 200), colA, mid)

    // Counts move on any change; mood only on a noticeable one
    let delta = null
    let threshold = 0
    if (r.numeric) delta = r.b - r.a
    else if (r.avgA != null && r.avgB != null) { delta = r.avgB - r.avgA; threshold = 0.15 }
    const up = delta > threshold
    const down = delta < -threshold
    const tag = up ? '▲' : down ? '▼' : ''
    ctx.fillStyle = up ? ACCENT : down ? DOWN : INK
    ctx.font = `800 40px ${SANS}`
    const shown = fitText(ctx, String(fb), 240)
    ctx.fillText(shown, colB - (tag ? 50 : 0), mid)
    if (tag) {
      ctx.font = `700 30px ${SANS}`
      ctx.fillText(tag, colB, mid - 2)
    }
    y += ROW
  }
  ctx.strokeStyle = LINE
  ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(right, y); ctx.stroke()

  // Little legend pill
  ctx.fillStyle = '#ffffff'
  roundRect(ctx, CARD_W / 2 - 240, CARD_H - 210, 480, 64, 32)
  ctx.fill()
  ctx.fillStyle = MUTED
  ctx.font = `500 26px ${SANS}`
  ctx.textAlign = 'center'
  const until = cur.end.toLocaleDateString('en', { month: 'short', day: 'numeric' })
  ctx.fillText(cur.isCurrent ? `Both years from Jan 1 to ${until}` : 'Full years, side by side', CARD_W / 2, CARD_H - 168)

  brandLine(ctx, ACCENT)
}
