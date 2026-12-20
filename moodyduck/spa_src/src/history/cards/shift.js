// "Then vs now": the start of the year next to its end.

import {
  CARD_W, CARD_H, SANS, SERIF, INK, MUTED, fmtNum,
  fitText, roundRect, brandLine, cardHeading, drawMoodFace, iconBadge,
} from './common'

const BG = '#faeade'
const PANEL = '#fffaf5'
const ACCENT = '#9e4226'
const UP = '#36694c'

function panel(ctx, x, y, w, h, side) {
  ctx.save()
  ctx.shadowColor = 'rgba(105,46,33,0.12)'
  ctx.shadowBlur = 24
  ctx.shadowOffsetY = 8
  ctx.fillStyle = PANEL
  roundRect(ctx, x, y, w, h, 36)
  ctx.fill()
  ctx.restore()

  const cx = x + w / 2
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = MUTED
  ctx.font = `600 32px ${SANS}`
  ctx.fillText(side.label.toUpperCase(), cx, y + 70)
  if (side.mood) drawMoodFace(ctx, cx, y + 190, 70, side.mood)
  ctx.fillStyle = INK
  ctx.font = `800 52px ${SANS}`
  ctx.fillText(fitText(ctx, side.mood?.name ?? '—', w - 40), cx, y + 340)
  ctx.fillStyle = MUTED
  ctx.font = `500 30px ${SANS}`
  ctx.fillText(`${fmtNum(side.daysLogged)} of ${fmtNum(side.span)} days`, cx, y + 395)
  ctx.fillText(`${fmtNum(side.entries)} entries`, cx, y + 437)
}

function changeRow(ctx, y, title, a, detail, color) {
  ctx.fillStyle = MUTED
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.font = `600 30px ${SANS}`
  ctx.fillText(title.toUpperCase(), 110, y)
  iconBadge(ctx, a.icon, 166, y + 90, 56, a.color || color)
  ctx.fillStyle = INK
  ctx.font = `700 46px ${SANS}`
  ctx.fillText(fitText(ctx, a.name, CARD_W - 560), 250, y + 104)
  ctx.textAlign = 'right'
  ctx.fillStyle = color
  ctx.font = `800 46px ${SANS}`
  ctx.fillText(detail, CARD_W - 110, y + 104)
}

export function drawShiftCard(canvas, s, t) {
  canvas.width = CARD_W
  canvas.height = CARD_H
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = BG
  ctx.fillRect(0, 0, CARD_W, CARD_H)

  cardHeading(ctx, `${s.year}, start to finish`, 'Then vs now', { kickerColor: MUTED, titleColor: INK, y: 200, titleFont: SERIF })

  const w = 400
  const h = 480
  const y = 420
  panel(ctx, 100, y, w, h, t.then)
  panel(ctx, CARD_W - 100 - w, y, w, h, t.now)

  // Arrow between the panels
  const ax = CARD_W / 2
  const ay = y + h / 2 - 40
  ctx.fillStyle = ACCENT
  ctx.beginPath()
  ctx.moveTo(ax - 34, ay - 26); ctx.lineTo(ax + 6, ay - 26); ctx.lineTo(ax + 6, ay - 50)
  ctx.lineTo(ax + 44, ay); ctx.lineTo(ax + 6, ay + 50); ctx.lineTo(ax + 6, ay + 26); ctx.lineTo(ax - 34, ay + 26)
  ctx.closePath()
  ctx.fill()

  let ry = y + h + 120
  if (t.moodChange != null) {
    const txt = Math.abs(t.moodChange) < 0.1
      ? 'Your mood held steady'
      : t.moodChange > 0 ? `Mood up ${t.moodChange.toFixed(1)} points` : `Mood down ${Math.abs(t.moodChange).toFixed(1)} points`
    ctx.fillStyle = INK
    ctx.textAlign = 'center'
    ctx.font = `italic 52px ${SERIF}`
    ctx.fillText(txt, CARD_W / 2, ry)
    ry += 100
  }
  if (t.pickedUp) {
    changeRow(ctx, ry, 'Picked up', t.pickedUp, `${t.pickedUp.then} → ${t.pickedUp.now}×`, UP)
    ry += 210
  }
  if (t.faded) {
    changeRow(ctx, ry, 'Let go of', t.faded, `${t.faded.then} → ${t.faded.now}×`, ACCENT)
  }

  brandLine(ctx, ACCENT)
}
