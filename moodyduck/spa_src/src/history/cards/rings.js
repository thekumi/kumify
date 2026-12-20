// The "rings" card: the year as a mood clock. Each day is a spoke, starting at
// the top with January 1 and running clockwise; its colour is the day's mood
// and its length grows with how good the day was.

import {
  CARD_W, CARD_H, SANS, MONTHS, fmtNum,
  phosphorGlyph, spaced, fitText, fitFont, drawMoodFace, roundRect, moodColor,
} from './common'

const NIGHT = '#1e3829'     // sage-900
const CREAM = '#fdf6f0'
const FAINT = 'rgba(253,246,240,0.10)'
const SOFT = 'rgba(253,246,240,0.65)'

function localKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function drawClock(ctx, s, cx, cy) {
  const INNER = 170
  const MIN_LEN = 60
  const MAX_LEN = 250
  const isMonth = s.month != null
  const first = isMonth ? new Date(s.year, s.month, 1) : new Date(s.year, 0, 1)
  const next = isMonth ? new Date(s.year, s.month + 1, 1) : new Date(s.year + 1, 0, 1)
  const yearDays = Math.round((next - first) / 86400000)
  const step = (Math.PI * 2) / yearDays
  const { min, max } = s.moodRange
  const span = max - min || 1

  ctx.save()
  ctx.translate(cx, cy)
  ctx.lineCap = 'round'
  ctx.lineWidth = isMonth ? 26 : Math.max(2, INNER * step * 0.95)
  for (let i = 0; i < yearDays; i++) {
    const day = new Date(first.getFullYear(), first.getMonth(), first.getDate() + i)
    const key = localKey(day)
    const a = -Math.PI / 2 + i * step
    const v = s.dayMoodValues[key]
    let len
    if (v != null) {
      len = MIN_LEN + ((v - min) / span) * (MAX_LEN - MIN_LEN)
      ctx.strokeStyle = s.dayMoodColors[key] || SOFT
    } else if (s.loggedDays.has(key)) {
      len = MIN_LEN * 0.8
      ctx.strokeStyle = SOFT
    } else {
      len = 22
      ctx.strokeStyle = day > s.end ? 'rgba(253,246,240,0.05)' : FAINT
    }
    ctx.beginPath()
    ctx.moveTo(Math.cos(a) * INNER, Math.sin(a) * INNER)
    ctx.lineTo(Math.cos(a) * (INNER + len), Math.sin(a) * (INNER + len))
    ctx.stroke()
  }

  // Month ticks and labels
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = `600 26px ${SANS}`
  const marks = isMonth
    ? [1, 8, 15, 22, 29].filter(d => d <= yearDays).map(d => ({ idx: d - 1, label: String(d), span: 0 }))
    : MONTHS.map((label, m) => ({ idx: Math.round((new Date(s.year, m, 1) - first) / 86400000), label, span: 15 }))
  for (const { idx: dayIdx, label, span: labelSpan } of marks) {
    const a = -Math.PI / 2 + dayIdx * step
    ctx.strokeStyle = 'rgba(253,246,240,0.35)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(Math.cos(a) * (INNER - 26), Math.sin(a) * (INNER - 26))
    ctx.lineTo(Math.cos(a) * (INNER - 8), Math.sin(a) * (INNER - 8))
    ctx.stroke()
    const mid = a + step * labelSpan
    ctx.fillStyle = SOFT
    ctx.fillText(label, Math.cos(mid) * (INNER + MAX_LEN + 44), Math.sin(mid) * (INNER + MAX_LEN + 44))
  }

  // Centre: overall mood
  if (s.overallMood) {
    drawMoodFace(ctx, 0, -28, 52, s.overallMood)
    ctx.fillStyle = CREAM
    ctx.font = `700 34px ${SANS}`
    ctx.fillText(fitText(ctx, `mostly ${s.overallMood.name?.toLowerCase() ?? ''}`, INNER * 1.7), 0, 62)
  }
  ctx.restore()
}

function drawBreakdown(ctx, s, x, y, w) {
  const total = s.moodBreakdown.reduce((a, b) => a + b.count, 0)
  if (!total) return 0
  const H = 34
  ctx.save()
  roundRect(ctx, x, y, w, H, H / 2)
  ctx.clip()
  let bx = x
  for (const { mood, count } of s.moodBreakdown) {
    const bw = (count / total) * w
    ctx.fillStyle = moodColor(mood)
    ctx.fillRect(bx, y, bw + 1, H)
    bx += bw
  }
  ctx.restore()

  // Legend, two columns, best moods first
  const shown = s.moodBreakdown.slice(0, 6)
  const colW = w / 2
  ctx.textBaseline = 'middle'
  shown.forEach(({ mood, count }, i) => {
    const lx = x + (i % 2) * colW
    const ly = y + H + 50 + Math.floor(i / 2) * 52
    ctx.fillStyle = moodColor(mood)
    ctx.beginPath(); ctx.arc(lx + 12, ly, 12, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = CREAM
    ctx.textAlign = 'left'
    ctx.font = `500 32px ${SANS}`
    ctx.fillText(fitText(ctx, mood.name ?? '?', colW - 170), lx + 40, ly)
    ctx.textAlign = 'right'
    ctx.fillStyle = SOFT
    ctx.font = `600 32px ${SANS}`
    ctx.fillText(`${Math.round((count / total) * 100)}%`, lx + colW - 30, ly)
  })
  return H + 50 + Math.ceil(shown.length / 2) * 52
}

function facts(s) {
  const out = []
  if (s.happiestWeekday) out.push({ icon: 'ph ph-confetti', text: `Happiest on ${s.happiestWeekday.name}s` })
  if (s.favouriteTime) out.push({ icon: s.favouriteTime.icon, text: `A true ${s.favouriteTime.name}` })
  if (s.busiestDay) {
    const d = s.busiestDay.date
    out.push({ icon: 'ph ph-lightning', text: `Busiest day: ${MONTHS[d.getMonth()].charAt(0)}${MONTHS[d.getMonth()].slice(1).toLowerCase()} ${d.getDate()} · ${fmtNum(s.busiestDay.count)} entries` })
  }
  return out
}

export function drawRingsCard(canvas, s) {
  canvas.width = CARD_W
  canvas.height = CARD_H
  const ctx = canvas.getContext('2d')

  const glow = ctx.createRadialGradient(540, 790, 100, 540, 790, 900)
  glow.addColorStop(0, '#2b543d')
  glow.addColorStop(1, NIGHT)
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, CARD_W, CARD_H)

  ctx.fillStyle = SOFT
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.font = `600 30px ${SANS}`
  spaced(ctx, s.month != null ? 'A MONTH IN MOODS' : 'A YEAR IN MOODS', CARD_W / 2, 150, 8, 'center')
  ctx.fillStyle = CREAM
  fitFont(ctx, s.label, px => `800 ${px}px ${SANS}`, 120, CARD_W - 160)
  ctx.fillText(s.label, CARD_W / 2, 270)

  drawClock(ctx, s, CARD_W / 2, 790)

  let y = 1300
  y += drawBreakdown(ctx, s, 110, y, CARD_W - 220)

  const list = facts(s)
  if (list.length) {
    y += 40
    ctx.strokeStyle = 'rgba(253,246,240,0.18)'
    ctx.lineWidth = 2
    ctx.beginPath(); ctx.moveTo(110, y); ctx.lineTo(CARD_W - 110, y); ctx.stroke()
    y += 30
    for (const f of list) {
      y += 58
      const glyph = phosphorGlyph(f.icon)
      ctx.textBaseline = 'middle'
      ctx.textAlign = 'left'
      if (glyph) {
        ctx.fillStyle = '#f5b83d'
        ctx.font = '40px Phosphor'
        ctx.fillText(glyph, 110, y)
      }
      ctx.fillStyle = CREAM
      ctx.font = `500 34px ${SANS}`
      ctx.fillText(fitText(ctx, f.text, CARD_W - 290), 172, y + 1)
    }
  }

  ctx.fillStyle = SOFT
  ctx.textBaseline = 'alphabetic'
  ctx.font = `700 34px ${SANS}`
  spaced(ctx, 'MADE WITH MOODYDUCK', CARD_W / 2, CARD_H - 70, 4, 'center')
}
