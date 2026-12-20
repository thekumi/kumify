// The "snapshots" card: a scrapbook page with up to four taped-in polaroids
// and the year's highlights as stickers underneath.

import {
  CARD_W, CARD_H, SANS, SERIF, INK, MONTH_NAMES, fmtNum,
  phosphorGlyph, spaced, fitText, fitFont, drawDuck, drawMoodFace, drawCover, roundRect,
} from './common'

const PAGE = '#fdf6f0'      // clay-50
const DOTS = '#ead9c9'
const ACCENT = '#36694c'    // sage-600
const DUCK = '#f5b83d'
const TAPES = ['rgba(235,180,143,0.8)', 'rgba(155,193,167,0.8)', 'rgba(245,184,61,0.7)', 'rgba(196,181,253,0.75)']

// Frame centres, sizes and tilts per number of photos.
const LAYOUTS = {
  1: [{ x: 540, y: 780, s: 1.5, r: -0.03 }],
  2: [{ x: 320, y: 700, s: 1.08, r: -0.05 }, { x: 760, y: 860, s: 1.08, r: 0.04 }],
  3: [{ x: 300, y: 580, s: 0.95, r: -0.06 }, { x: 780, y: 600, s: 0.95, r: 0.05 }, { x: 540, y: 1075, s: 0.95, r: -0.02 }],
  4: [{ x: 300, y: 560, s: 0.95, r: -0.06 }, { x: 785, y: 580, s: 0.95, r: 0.045 }, { x: 300, y: 1085, s: 0.95, r: 0.035 }, { x: 785, y: 1065, s: 0.95, r: -0.04 }],
}

function polaroid(ctx, slot, photo, i) {
  const W = 400 * slot.s
  const PAD = 22 * slot.s
  const CAP = 74 * slot.s
  const H = W - PAD * 2 + PAD + CAP
  ctx.save()
  ctx.translate(slot.x, slot.y)
  ctx.rotate(slot.r)

  ctx.save()
  ctx.shadowColor = 'rgba(60,40,20,0.22)'
  ctx.shadowBlur = 30
  ctx.shadowOffsetY = 12
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(-W / 2, -H / 2, W, H)
  ctx.restore()

  const inner = W - PAD * 2
  if (photo?.image) {
    drawCover(ctx, photo.image, -W / 2 + PAD, -H / 2 + PAD, inner, inner)
  } else {
    ctx.fillStyle = '#e7e5e4'
    ctx.fillRect(-W / 2 + PAD, -H / 2 + PAD, inner, inner)
  }

  if (photo?.timestamp) {
    const d = new Date(photo.timestamp)
    ctx.fillStyle = '#57534e'
    ctx.font = `italic ${Math.round(34 * slot.s)}px ${SERIF}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(`${d.getDate()} ${MONTH_NAMES[d.getMonth()]}`, 0, H / 2 - CAP / 2)
  }

  // Washi tape across the top edge
  ctx.save()
  ctx.translate(0, -H / 2)
  ctx.rotate(i % 2 ? 0.08 : -0.06)
  ctx.fillStyle = TAPES[i % TAPES.length]
  const tw = 170 * slot.s
  const th = 46 * slot.s
  ctx.beginPath()
  ctx.moveTo(-tw / 2, -th / 2)
  for (let k = 0; k <= 6; k++) ctx.lineTo(-tw / 2 + (k % 2 ? 6 : 0), -th / 2 + (th * k) / 6)
  ctx.lineTo(tw / 2, th / 2)
  for (let k = 6; k >= 0; k--) ctx.lineTo(tw / 2 - (k % 2 ? 6 : 0), -th / 2 + (th * k) / 6)
  ctx.closePath()
  ctx.fill()
  ctx.restore()

  ctx.restore()
  return { W, H }
}

function sticker(ctx, x, y, r, fill) {
  ctx.save()
  ctx.shadowColor = 'rgba(60,40,20,0.22)'
  ctx.shadowBlur = 18
  ctx.shadowOffsetY = 6
  ctx.fillStyle = '#ffffff'
  ctx.beginPath(); ctx.arc(x, y, r + 8, 0, Math.PI * 2); ctx.fill()
  ctx.restore()
  ctx.fillStyle = fill
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill()
}

// Chips: [{ lead?, leadColor?, icon?, iconColor?, text, filled? }]
function layoutChips(ctx, chips, maxW) {
  const H = 84
  const GAP = 18
  const measured = chips.map(c => {
    ctx.font = `600 36px ${SANS}`
    let w = 56 + ctx.measureText(c.text).width
    if (c.lead) w += ctx.measureText(c.lead).width + 16
    if (c.icon) w += 48
    return { ...c, w: Math.min(w, maxW) }
  })
  const rows = [[]]
  let rowW = 0
  for (const c of measured) {
    if (rows.at(-1).length && rowW + GAP + c.w > maxW) { rows.push([]); rowW = 0 }
    rowW += (rows.at(-1).length ? GAP : 0) + c.w
    rows.at(-1).push(c)
  }
  return { rows, H, GAP }
}

function drawChips(ctx, layout, top) {
  const { rows, H, GAP } = layout
  rows.forEach((row, ri) => {
    const total = row.reduce((a, c) => a + c.w, 0) + GAP * (row.length - 1)
    let x = CARD_W / 2 - total / 2
    const y = top + ri * (H + GAP)
    for (const c of row) {
      ctx.save()
      ctx.shadowColor = 'rgba(60,40,20,0.12)'
      ctx.shadowBlur = 14
      ctx.shadowOffsetY = 5
      ctx.fillStyle = c.filled ? ACCENT : '#ffffff'
      roundRect(ctx, x, y, c.w, H, H / 2)
      ctx.fill()
      ctx.restore()

      let cx = x + 28
      const mid = y + H / 2
      ctx.textBaseline = 'middle'
      ctx.textAlign = 'left'
      if (c.lead) {
        ctx.font = `700 36px ${SANS}`
        ctx.fillStyle = c.leadColor || ACCENT
        ctx.fillText(c.lead, cx, mid + 1)
        cx += ctx.measureText(c.lead).width + 16
      }
      const glyph = c.icon && phosphorGlyph(c.icon)
      if (glyph) {
        ctx.font = '38px Phosphor'
        ctx.fillStyle = c.iconColor || ACCENT
        ctx.fillText(glyph, cx, mid + 1)
        cx += 48
      }
      ctx.font = `600 36px ${SANS}`
      ctx.fillStyle = c.filled ? '#ffffff' : INK
      ctx.fillText(fitText(ctx, c.text, x + c.w - 28 - cx), cx, mid + 1)
      x += c.w + GAP
    }
  })
  return rows.length * (H + GAP) - GAP
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {object} s       yearSummary() result
 * @param {object[]} photos  [{ image: ImageBitmap|HTMLImageElement, timestamp }], up to 4
 * @param {number} photoCount  number of usable photos that year (for the header)
 */
export function drawSnapshotsCard(canvas, s, photos, photoCount) {
  canvas.width = CARD_W
  canvas.height = CARD_H
  const ctx = canvas.getContext('2d')

  // Dotted scrapbook page
  ctx.fillStyle = PAGE
  ctx.fillRect(0, 0, CARD_W, CARD_H)
  ctx.fillStyle = DOTS
  for (let y = 30; y < CARD_H; y += 40) {
    for (let x = 30; x < CARD_W; x += 40) {
      ctx.beginPath(); ctx.arc(x, y, 2.2, 0, Math.PI * 2); ctx.fill()
    }
  }

  // Header
  ctx.fillStyle = INK
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'
  const title = `My ${s.month != null ? MONTH_NAMES[s.month] : s.year}`
  fitFont(ctx, title, px => `700 ${px}px ${SERIF}`, 132, CARD_W - 160 - 300)
  ctx.fillText(title, 80, 250)
  if (photoCount) {
    ctx.fillStyle = ACCENT
    ctx.font = `600 38px ${SANS}`
    ctx.textAlign = 'right'
    ctx.fillText(`${fmtNum(photoCount)} ${photoCount === 1 ? 'photo' : 'photos'}`, CARD_W - 80, 240)
  }

  // Polaroids
  const shown = photos.slice(0, 4)
  const layout = LAYOUTS[Math.max(1, shown.length)]
  const frames = layout.map((slot, i) => ({ slot, ...polaroid(ctx, slot, shown[i], i) }))

  // Overall-mood sticker on the top-right corner of the second frame (or the only one)
  if (s.overallMood) {
    const f = frames[Math.min(1, frames.length - 1)]
    const sx = f.slot.x + f.W / 2 - 20
    const sy = f.slot.y - f.H / 2 + 20
    sticker(ctx, sx, sy, 62, '#ffffff')
    drawMoodFace(ctx, sx, sy + 2, 44, s.overallMood)
  }

  // Duck sticker with the year, where the frames meet
  const dx = shown.length >= 2 ? 542 : 250
  const dy = shown.length === 4 ? 822 : shown.length === 3 ? 815 : shown.length === 2 ? 1120 : 450
  sticker(ctx, dx, dy, 100, DUCK)
  drawDuck(ctx, dx, dy - 18, 110, INK)
  ctx.fillStyle = INK
  ctx.font = `800 36px ${SANS}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  spaced(ctx, String(s.year), dx, dy + 54, 3, 'center')

  // Highlights
  const chips = [
    { icon: 'ph ph-calendar-check', iconColor: ACCENT, text: `${fmtNum(s.daysLogged)} ${s.daysLogged === 1 ? 'day' : 'days'}` },
  ]
  if (s.longestStreak > 1) chips.push({ icon: 'ph ph-flame', iconColor: '#ea580c', text: `${fmtNum(s.longestStreak)}-day streak` })
  if (s.bestMonth) chips.push({ icon: 'ph ph-sun', iconColor: '#f59e0b', text: `${MONTH_NAMES[s.bestMonth.month]} was best` })
  s.topActivities.slice(0, 3).forEach((a, i) => {
    chips.push({ lead: `#${i + 1}`, icon: a.icon, iconColor: a.color || ACCENT, text: a.name })
  })
  const others = s.topActivities.length > 3
    ? s.moreActivities.kinds + s.topActivities.length - 3
    : s.moreActivities.kinds
  if (others) chips.push({ text: `+${fmtNum(others)} more`, filled: true })

  const bottomOfFrames = Math.max(...frames.map(f => f.slot.y + f.H / 2 * Math.cos(f.slot.r) + f.W / 2 * Math.abs(Math.sin(f.slot.r))))
  const chipLayout = layoutChips(ctx, chips, CARD_W - 140)
  const chipsH = chipLayout.rows.length * (chipLayout.H + chipLayout.GAP) - chipLayout.GAP
  const top = Math.min(Math.max(bottomOfFrames + 70, dy + 140), CARD_H - 170 - chipsH)
  drawChips(ctx, chipLayout, top)

  ctx.fillStyle = ACCENT
  ctx.font = `700 34px ${SANS}`
  ctx.textBaseline = 'alphabetic'
  spaced(ctx, 'MADE WITH MOODYDUCK', CARD_W / 2, CARD_H - 80, 4, 'center')
}
