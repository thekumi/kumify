// The "receipt" card: a till receipt of the year.

import {
  CARD_W, CARD_H, MONO, SANS, INK, MUTED, MONTHS, MONTH_NAMES, fmtNum,
  phosphorGlyph, spaced, fitText, drawDuck, drawMoodFace,
} from './common'

const PAPER = '#fffdf8'
const STAMP = '#2b543d'   // sage-700

// Background choices for the receipt; `brand` is the colour of the footer line.
export const RECEIPT_THEMES = [
  { id: 'clay', label: 'Clay', bg: '#c05530', brand: 'rgba(255,255,255,0.75)' },
  { id: 'sage', label: 'Sage', bg: '#36694c', brand: 'rgba(255,255,255,0.75)' },
  { id: 'night', label: 'Night', bg: '#1e1b4b', brand: 'rgba(255,255,255,0.7)' },
  { id: 'duck', label: 'Duck', bg: '#f5b83d', brand: 'rgba(28,25,23,0.7)' },
  { id: 'lilac', label: 'Lilac', bg: '#c4b5fd', brand: 'rgba(28,25,23,0.65)' },
  { id: 'sky', label: 'Sky', bg: '#7dd3fc', brand: 'rgba(28,25,23,0.65)' },
]
const EMPTY_PIXEL = '#ece8e3'

function dashed(ctx, x1, x2, y) {
  ctx.save()
  ctx.strokeStyle = INK
  ctx.lineWidth = 4
  ctx.setLineDash([16, 10])
  ctx.beginPath()
  ctx.moveTo(x1, y)
  ctx.lineTo(x2, y)
  ctx.stroke()
  ctx.restore()
}

function zigzagPaper(ctx, x, y, w, h) {
  const tooth = 30
  const depth = 22
  const n = Math.round(w / tooth)
  const step = w / n
  ctx.beginPath()
  ctx.moveTo(x, y)
  for (let i = 0; i < n; i++) {
    ctx.lineTo(x + step * (i + 0.5), y - depth)
    ctx.lineTo(x + step * (i + 1), y)
  }
  ctx.lineTo(x + w, y + h)
  for (let i = n; i > 0; i--) {
    ctx.lineTo(x + step * (i - 0.5), y + h + depth)
    ctx.lineTo(x + step * (i - 1), y + h)
  }
  ctx.closePath()
}

function drawStamp(ctx, cx, cy, year) {
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate(0.22)
  ctx.globalAlpha = 0.88
  ctx.strokeStyle = STAMP
  ctx.fillStyle = STAMP
  ctx.lineWidth = 7
  ctx.beginPath(); ctx.arc(0, 0, 108, 0, Math.PI * 2); ctx.stroke()
  ctx.lineWidth = 3
  ctx.setLineDash([9, 7])
  ctx.beginPath(); ctx.arc(0, 0, 66, 0, Math.PI * 2); ctx.stroke()
  ctx.setLineDash([])
  drawDuck(ctx, 0, -6, 84, STAMP)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  // Text around the ring, between the outer and inner circle
  const ringText = (text, centerAngle, outward) => {
    const step = 0.155
    const start = centerAngle - (step * (text.length - 1)) / 2 * (outward ? 1 : -1)
    ;[...text].forEach((ch, i) => {
      const a = start + i * step * (outward ? 1 : -1)
      ctx.save()
      ctx.rotate(a)
      ctx.translate(0, outward ? -86 : 86)
      ctx.fillText(ch, 0, 0)
      ctx.restore()
    })
  }
  ctx.font = `700 22px ${MONO}`
  ringText('QUACK-CERTIFIED', 0, true)
  ctx.font = `700 26px ${MONO}`
  ringText(String(year), 0, false)
  ctx.restore()
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {ReturnType<import("../yearReview").yearSummary>} s
 */
/**
 * Options: `theme` (an id from RECEIPT_THEMES) and `name`, printed under the
 * heading when given.
 */
export function drawReceiptCard(canvas, s, opts = {}) {
  const theme = RECEIPT_THEMES.find(t => t.id === opts.theme) ?? RECEIPT_THEMES[0]
  const name = (opts.name ?? '').trim().slice(0, 24)
  const isMonth = s.month != null
  canvas.width = CARD_W
  canvas.height = CARD_H
  const ctx = canvas.getContext('2d')

  ctx.fillStyle = theme.bg
  ctx.fillRect(0, 0, CARD_W, CARD_H)

  // Paper geometry
  const px = 110
  const pw = 860
  const left = px + 60
  const right = px + pw - 60
  const inner = right - left

  // Rows to print below the activities
  const statRows = [
    ['ENTRIES', fmtNum(s.entries)],
    ['LONGEST STREAK', `${fmtNum(s.longestStreak)} ${s.longestStreak === 1 ? 'DAY' : 'DAYS'}`],
  ]
  if (s.dreams) statRows.push(['DREAMS', fmtNum(s.dreams)])
  if (s.media) statRows.push(['PHOTOS & MEDIA', fmtNum(s.media)])
  if (s.words) statRows.push(['WORDS WRITTEN', fmtNum(s.words)])
  if (s.bestMonth) statRows.push(['BEST MONTH', MONTH_NAMES[s.bestMonth.month].toUpperCase()])

  const actRows = s.topActivities.length + (s.moreActivities.kinds ? 1 : 0)
  const ACT_H = 62
  const STAT_H = 56
  const PIX_ROW = 19
  const CAL_ROW = 56
  const calWeeks = isMonth ? Math.ceil((((s.start.getDay() + 6) % 7) + new Date(s.year, s.month + 1, 0).getDate()) / 7) : 0
  const heights = {
    header: 250 + (name ? 50 : 0),
    acts: actRows ? actRows * ACT_H + 50 : 0,
    stats: statRows.length * STAT_H + 50,
    mood: 140,
    pixels: isMonth ? calWeeks * CAL_ROW + 100 : 12 * PIX_ROW + 70,
    footer: 100,
  }
  const ph = Object.values(heights).reduce((a, b) => a + b, 0)
  const py = Math.max(150, (CARD_H - 120 - ph) / 2)

  // Slight tilt, like it was just torn off the printer
  ctx.save()
  ctx.translate(CARD_W / 2, py + ph / 2)
  ctx.rotate(-0.025)
  ctx.translate(-CARD_W / 2, -(py + ph / 2))

  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,0.28)'
  ctx.shadowBlur = 40
  ctx.shadowOffsetY = 16
  ctx.fillStyle = PAPER
  zigzagPaper(ctx, px, py, pw, ph)
  ctx.fill()
  ctx.restore()

  ctx.fillStyle = INK
  ctx.textBaseline = 'alphabetic'
  let y = py + 100

  // Header
  ctx.font = `700 60px ${MONO}`
  spaced(ctx, 'MOODYDUCK', CARD_W / 2, y, 10, 'center')
  y += 58
  ctx.font = `32px ${MONO}`
  spaced(ctx, isMonth ? '· MONTH IN REVIEW ·' : '· YEAR IN REVIEW ·', CARD_W / 2, y, 6, 'center')
  if (name) {
    y += 50
    ctx.font = `600 30px ${MONO}`
    spaced(ctx, fitText(ctx, `FOR ${name.toUpperCase()}`, inner), CARD_W / 2, y, 4, 'center')
  }
  y += 72
  const fmtDay = d => `${MONTHS[d.getMonth()]} ${d.getDate()}`
  ctx.font = `30px ${MONO}`
  ctx.textAlign = 'left'
  ctx.fillText(`${fmtDay(s.start)} – ${fmtDay(s.end)}, ${s.year}`, left, y)
  ctx.textAlign = 'right'
  ctx.fillText(`${fmtNum(s.daysLogged)} ${s.daysLogged === 1 ? 'DAY' : 'DAYS'}`, right, y)
  y += 20
  dashed(ctx, left, right, y)

  // Activities
  if (actRows) {
    y += 20
    for (const a of s.topActivities) {
      y += ACT_H
      const glyph = phosphorGlyph(a.icon)
      if (glyph) {
        ctx.font = '44px Phosphor'
        ctx.textAlign = 'left'
        ctx.fillText(glyph, left, y + 4)
      }
      ctx.font = `34px ${MONO}`
      ctx.textAlign = 'right'
      const qty = `×${fmtNum(a.count)}`
      ctx.fillText(qty, right, y)
      const qtyW = ctx.measureText(qty).width
      ctx.textAlign = 'left'
      ctx.fillText(fitText(ctx, a.name.toUpperCase(), inner - 70 - qtyW - 24), left + 70, y)
    }
    if (s.moreActivities.kinds) {
      y += ACT_H
      ctx.font = `34px ${MONO}`
      ctx.textAlign = 'left'
      ctx.fillText('+', left + 12, y)
      ctx.fillText(`${s.moreActivities.kinds} MORE`, left + 70, y)
      ctx.textAlign = 'right'
      ctx.fillText(`×${fmtNum(s.moreActivities.count)}`, right, y)
    }
    y += 30
    dashed(ctx, left, right, y)
  }

  // Stats
  y += 14
  ctx.font = `32px ${MONO}`
  for (const [label, value] of statRows) {
    y += STAT_H
    ctx.textAlign = 'left'
    ctx.fillText(label, left, y)
    ctx.textAlign = 'right'
    ctx.fillText(value, right, y)
  }
  y += 36

  // Total mood
  y += 90
  ctx.font = `800 46px ${MONO}`
  ctx.textAlign = 'left'
  ctx.fillText('TOTAL MOOD', left, y)
  const moodName = (s.overallMood?.name || '—').toUpperCase()
  ctx.font = `800 52px ${MONO}`
  ctx.textAlign = 'right'
  const shownMood = fitText(ctx, moodName, inner - 420)
  ctx.fillText(shownMood, right, y)
  const nameW = ctx.measureText(shownMood).width
  if (s.overallMood) drawMoodFace(ctx, right - nameW - 52, y - 17, 32, s.overallMood)
  y += 40
  dashed(ctx, left, right, y)

  // Mood pixels. Year: one row per month, one cell per day. Month: a calendar.
  y += 34
  ctx.font = `600 16px ${MONO}`
  if (isMonth) {
    const cw = inner / 7
    ctx.fillStyle = MUTED
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ;['M', 'T', 'W', 'T', 'F', 'S', 'S'].forEach((d, i) => ctx.fillText(d, left + cw * i + cw / 2, y + 8))
    const offset = (s.start.getDay() + 6) % 7
    const days = new Date(s.year, s.month + 1, 0).getDate()
    for (let d = 1; d <= days; d++) {
      const idx = offset + d - 1
      const key = `${s.year}-${String(s.month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
      ctx.fillStyle = s.dayMoodColors[key] || (s.loggedDays.has(key) ? '#a8a29e' : EMPTY_PIXEL)
      ctx.fillRect(left + (idx % 7) * cw + 4, y + 30 + Math.floor(idx / 7) * CAL_ROW, cw - 8, CAL_ROW - 8)
    }
  } else {
    const labelW = 40
    const cell = (inner - labelW) / 31
    for (let m = 0; m < 12; m++) {
      const rowY = y + m * PIX_ROW
      ctx.fillStyle = MUTED
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      ctx.fillText(MONTHS[m][0], left, rowY + (PIX_ROW - 4) / 2)
      const daysInMonth = new Date(s.year, m + 1, 0).getDate()
      for (let d = 1; d <= daysInMonth; d++) {
        const key = `${s.year}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
        ctx.fillStyle = s.dayMoodColors[key] || (s.loggedDays.has(key) ? '#a8a29e' : EMPTY_PIXEL)
        ctx.fillRect(left + labelW + (d - 1) * cell, rowY, cell - 4, PIX_ROW - 4)
      }
    }
  }
  ctx.textBaseline = 'alphabetic'

  // Footer (pinned to the bottom of the paper)
  ctx.fillStyle = INK
  ctx.font = `30px ${MONO}`
  const footer = isMonth
    ? (s.isCurrent ? 'SEE YOU NEXT MONTH' : `THANK YOU FOR ${MONTH_NAMES[s.month].toUpperCase()}`)
    : (s.isCurrent ? `SEE YOU IN ${s.year + 1}` : `THANK YOU FOR ${s.year}`)
  spaced(ctx, footer, CARD_W / 2, py + ph - 40, 6, 'center')

  // Stamp over the top-right corner
  drawStamp(ctx, px + pw - 30, py + 10, s.year)
  ctx.restore()

  // Brand line
  ctx.fillStyle = theme.brand
  ctx.font = `700 34px ${SANS}`
  spaced(ctx, 'MADE WITH MOODYDUCK', CARD_W / 2, CARD_H - 70, 4, 'center')
}
