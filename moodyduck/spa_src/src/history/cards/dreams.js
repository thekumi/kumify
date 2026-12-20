// "Dreams": the year's nights under a starry sky.

import {
  CARD_W, CARD_H, SANS, SERIF, MONTHS, fmtNum,
  fitText, roundRect, brandLine, drawMoodFace, phosphorGlyph, spaced,
} from './common'

const CREAM = '#fdf6f0'
const SOFT = 'rgba(253,246,240,0.7)'
const GOLD = '#f5b83d'

function stars(ctx, seed) {
  let x = seed || 1
  const rnd = () => (x = (x * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 160; i++) {
    const px = rnd() * CARD_W
    const py = rnd() * CARD_H * 0.75
    const r = rnd() * 2.6 + 0.6
    ctx.globalAlpha = 0.25 + rnd() * 0.6
    ctx.fillStyle = CREAM
    ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill()
  }
  ctx.globalAlpha = 1
}

function stat(ctx, x, y, icon, value, label) {
  const glyph = phosphorGlyph(icon)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  if (glyph) {
    ctx.fillStyle = GOLD
    ctx.font = '46px Phosphor'
    ctx.fillText(glyph, x, y)
  }
  ctx.fillStyle = CREAM
  ctx.font = `800 60px ${SANS}`
  ctx.fillText(value, x, y + 80)
  ctx.fillStyle = SOFT
  ctx.font = `500 28px ${SANS}`
  ctx.fillText(label, x, y + 122)
}

export function drawDreamsCard(canvas, s, d) {
  canvas.width = CARD_W
  canvas.height = CARD_H
  const ctx = canvas.getContext('2d')
  const sky = ctx.createLinearGradient(0, 0, 0, CARD_H)
  sky.addColorStop(0, '#13123a')
  sky.addColorStop(0.6, '#2a2668')
  sky.addColorStop(1, '#3b2f7a')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, CARD_W, CARD_H)
  stars(ctx, s.year * 13 + (s.month ?? 0))

  // Crescent moon
  // Clip away a smaller offset disc rather than erasing it, so the sky
  // shows through the crescent's hollow.
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 0, CARD_W, CARD_H)
  ctx.arc(860, 230, 82, 0, Math.PI * 2, true)
  ctx.clip('evenodd')
  ctx.fillStyle = GOLD
  ctx.beginPath(); ctx.arc(820, 260, 90, 0, Math.PI * 2); ctx.fill()
  ctx.restore()

  ctx.fillStyle = SOFT
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.font = `600 30px ${SANS}`
  spaced(ctx, `NIGHTS OF ${s.label.toUpperCase()}`, 90, 230, 6)
  ctx.fillStyle = CREAM
  ctx.font = `700 190px ${SERIF}`
  ctx.fillText(fmtNum(d.count), 80, 440)
  ctx.font = `italic 64px ${SERIF}`
  ctx.fillText(d.count === 1 ? 'dream remembered' : 'dreams remembered', 90, 530)

  // Stats row
  const statsList = [['ph ph-sparkle', fmtNum(d.lucid), 'lucid']]
  if (d.naps) statsList.push(['ph ph-bed', fmtNum(d.naps), d.naps === 1 ? 'nap dream' : 'nap dreams'])
  if (d.daydreams) statsList.push(['ph ph-cloud', fmtNum(d.daydreams), d.daydreams === 1 ? 'daydream' : 'daydreams'])
  if (d.longestWords) statsList.push(['ph ph-scroll', fmtNum(d.longestWords), 'words, longest'])
  const shown = statsList.slice(0, 3)
  const colW = (CARD_W - 160) / shown.length
  shown.forEach(([icon, v, l], i) => stat(ctx, 80 + colW * i + colW / 2, 680, icon, v, l))

  // Dreams per month (year only)
  let y = 900
  if (s.month == null) {
    const max = Math.max(1, ...d.perMonth)
    const bw = (CARD_W - 180) / 12
    d.perMonth.forEach((n, m) => {
      const h = (n / max) * 220
      ctx.fillStyle = n ? 'rgba(245,184,61,0.85)' : 'rgba(253,246,240,0.12)'
      roundRect(ctx, 90 + m * bw + 8, y + 220 - Math.max(h, 8), bw - 16, Math.max(h, 8), 8)
      ctx.fill()
      ctx.fillStyle = SOFT
      ctx.font = `600 22px ${SANS}`
      ctx.textAlign = 'center'
      ctx.fillText(MONTHS[m][0], 90 + m * bw + bw / 2, y + 262)
    })
    y += 330
  }

  // Themes
  if (d.topThemes.length) {
    ctx.fillStyle = SOFT
    ctx.textAlign = 'left'
    ctx.font = `600 28px ${SANS}`
    spaced(ctx, 'RECURRING THEMES', 90, y, 5)
    y += 40
    let x = 90
    let rowY = y
    for (const t of d.topThemes) {
      ctx.font = `600 34px ${SANS}`
      const label = fitText(ctx, `${t.name} ×${t.count}`, 600)
      const w = ctx.measureText(label).width + 110
      if (x + w > CARD_W - 90) { x = 90; rowY += 96 }
      ctx.fillStyle = 'rgba(253,246,240,0.12)'
      roundRect(ctx, x, rowY, w, 76, 38)
      ctx.fill()
      const glyph = phosphorGlyph(t.icon)
      ctx.textBaseline = 'middle'
      if (glyph) { ctx.fillStyle = GOLD; ctx.font = '34px Phosphor'; ctx.fillText(glyph, x + 26, rowY + 39) }
      ctx.fillStyle = CREAM
      ctx.font = `600 34px ${SANS}`
      ctx.fillText(label, x + 76, rowY + 39)
      ctx.textBaseline = 'alphabetic'
      x += w + 18
    }
    y = rowY + 140
  }

  // Night vs day mood
  if (d.dreamMood && d.dayMood && y < CARD_H - 330) {
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    drawMoodFace(ctx, 130, y + 20, 34, d.dreamMood)
    ctx.fillStyle = CREAM
    ctx.font = `500 36px ${SANS}`
    ctx.fillText(fitText(ctx, `Nights mostly felt ${d.dreamMood.name?.toLowerCase()}`, CARD_W - 290), 190, y + 20)
    drawMoodFace(ctx, 130, y + 110, 34, d.dayMood)
    ctx.fillText(fitText(ctx, `Days mostly felt ${d.dayMood.name?.toLowerCase()}`, CARD_W - 290), 190, y + 110)
  }

  brandLine(ctx, SOFT)
}
