// "What lifts your mood": activities that go together with better days.

import {
  CARD_W, CARD_H, SANS, SERIF, INK, MUTED, fmtNum,
  fitText, roundRect, drawWrapped, brandLine, cardHeading, iconBadge,
} from './common'

const BG = '#fff7e6'
const ACCENT = '#36694c'
const TRACK = '#f1e6cf'

/**
 * @param {HTMLCanvasElement} canvas
 * @param {object} s     summary (for label)
 * @param {object} lift  moodLift() result
 */
export function drawLiftCard(canvas, s, lift) {
  canvas.width = CARD_W
  canvas.height = CARD_H
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = BG
  ctx.fillRect(0, 0, CARD_W, CARD_H)

  const rows = lift.lifts.slice(0, 5)
  const maxDelta = Math.max(...rows.map(r => r.delta))
  const left = 110
  const right = CARD_W - 110
  const ROW = 210
  // Centre the heading + rows + note as one block when there are few rows
  const blockH = 330 + rows.length * ROW + 200
  const top = Math.max(120, (CARD_H - 120 - blockH) / 2)

  // A small sun above the heading
  ctx.save()
  ctx.translate(CARD_W / 2, top)
  ctx.fillStyle = '#f5b83d'
  ctx.beginPath(); ctx.arc(0, 0, 34, 0, Math.PI * 2); ctx.fill()
  ctx.strokeStyle = '#f5b83d'
  ctx.lineWidth = 8
  ctx.lineCap = 'round'
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2
    ctx.beginPath()
    ctx.moveTo(Math.cos(a) * 50, Math.sin(a) * 50)
    ctx.lineTo(Math.cos(a) * 66, Math.sin(a) * 66)
    ctx.stroke()
  }
  ctx.restore()

  cardHeading(ctx, `What lifted ${s.label}`, 'Your mood boosters', { kickerColor: MUTED, titleColor: INK, y: top + 140, titleFont: SERIF, titleSize: 92 })

  let y = top + 360
  rows.forEach((r, i) => {
    const cy = y + i * ROW
    iconBadge(ctx, r.icon, left + 56, cy + 40, 56, r.color || ACCENT)
    ctx.fillStyle = INK
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    ctx.font = `700 44px ${SANS}`
    ctx.fillText(fitText(ctx, r.name, right - left - 330), left + 140, cy + 36)
    ctx.fillStyle = MUTED
    ctx.font = `500 30px ${SANS}`
    ctx.fillText(`on ${fmtNum(r.daysWith)} days`, left + 140, cy + 80)

    ctx.textAlign = 'right'
    ctx.fillStyle = ACCENT
    ctx.font = `800 64px ${SANS}`
    ctx.fillText(`+${r.delta.toFixed(1)}`, right, cy + 60)

    const barX = left + 140
    const barW = right - barX
    ctx.fillStyle = TRACK
    roundRect(ctx, barX, cy + 112, barW, 22, 11)
    ctx.fill()
    ctx.fillStyle = r.color || ACCENT
    roundRect(ctx, barX, cy + 112, Math.max(22, (r.delta / maxDelta) * barW), 22, 11)
    ctx.fill()
  })

  y += rows.length * ROW + 10
  ctx.fillStyle = MUTED
  ctx.textAlign = 'left'
  ctx.font = `400 30px ${SANS}`
  drawWrapped(ctx,
    `Average mood on days with each activity, compared with days without (mood points, ${fmtNum(lift.days)} days). These go together with good days; they don't have to be the cause.`,
    left, Math.min(y, CARD_H - 330), right - left, 42)

  brandLine(ctx, ACCENT)
}
