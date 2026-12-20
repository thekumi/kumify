// "Habits": one progress ring per habit.

import {
  CARD_W, CARD_H, SANS, INK, MUTED, fmtNum,
  fitText, brandLine, cardHeading, phosphorGlyph,
} from './common'

const BG = '#f3f8f4'
const ACCENT = '#36694c'
const AVOID = '#c05530'
const TRACK = '#dce8e0'

export function drawHabitsCard(canvas, s, habits) {
  canvas.width = CARD_W
  canvas.height = CARD_H
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = BG
  ctx.fillRect(0, 0, CARD_W, CARD_H)

  cardHeading(ctx, `Habits · ${s.label}`, 'Little by little', { kickerColor: MUTED, titleColor: INK, y: 200 })

  const shown = habits.slice(0, 6)
  const cols = shown.length === 1 ? 1 : 2
  const R = cols === 1 ? 190 : 118
  const cellW = (CARD_W - 160) / cols
  const cellH = cols === 1 ? 640 : 440
  const top = cols === 1 ? 480 : (shown.length <= 2 ? 560 : shown.length <= 4 ? 420 : 380)

  shown.forEach((h, i) => {
    const cx = 80 + cellW * (i % cols) + cellW / 2
    const cy = top + Math.floor(i / cols) * cellH + R
    const color = h.negative ? AVOID : (h.color || ACCENT)

    ctx.lineCap = 'round'
    ctx.lineWidth = R * 0.22
    ctx.strokeStyle = TRACK
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke()
    ctx.strokeStyle = color
    ctx.beginPath(); ctx.arc(cx, cy, R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.01, h.rate)); ctx.stroke()

    const glyph = phosphorGlyph(h.icon)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    if (glyph) {
      ctx.fillStyle = color
      ctx.font = `${Math.round(R * 0.42)}px Phosphor`
      ctx.fillText(glyph, cx, cy - R * 0.2)
    }
    ctx.fillStyle = INK
    ctx.font = `800 ${Math.round(R * 0.36)}px ${SANS}`
    ctx.fillText(`${Math.round(h.rate * 100)}%`, cx, cy + R * 0.28)

    ctx.textBaseline = 'alphabetic'
    ctx.font = `700 ${cols === 1 ? 52 : 38}px ${SANS}`
    ctx.fillText(fitText(ctx, h.name, cellW - 30), cx, cy + R + (cols === 1 ? 110 : 80))
    ctx.fillStyle = MUTED
    ctx.font = `500 ${cols === 1 ? 36 : 28}px ${SANS}`
    const sub = h.negative
      ? `${fmtNum(h.cleanDays)} clean days · best run ${fmtNum(h.longestClean)}`
      : h.goal ? `${fmtNum(h.days)} of ${fmtNum(h.expected)} planned` : `${fmtNum(h.days)} of ${fmtNum(h.totalDays)} days`
    ctx.fillText(fitText(ctx, sub, cellW - 30), cx, cy + R + (cols === 1 ? 165 : 122))
  })

  brandLine(ctx, ACCENT)
}
