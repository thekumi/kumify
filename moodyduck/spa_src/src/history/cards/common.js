// Shared drawing helpers for the year-in-review cards. Every card draws onto a
// 1080×1920 canvas (story format) so the same image can be shown, saved and shared.

export const CARD_W = 1080
export const CARD_H = 1920

export const MONO = 'ui-monospace, "SF Mono", "JetBrains Mono", Menlo, Consolas, "DejaVu Sans Mono", "Liberation Mono", monospace'
export const SANS = 'Inter, system-ui, sans-serif'
export const INK = '#1c1917'
export const MUTED = '#78716c'

export const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']
export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

export const fmtNum = n => Number(n).toLocaleString('en-US')

// Resolve a Phosphor class ("ph ph-heart") to its glyph by reading the
// ::before content of a throwaway element.
export function phosphorGlyph(iconClass) {
  if (typeof document === 'undefined' || !iconClass) return null
  const el = document.createElement('i')
  el.className = iconClass
  el.style.position = 'absolute'
  el.style.visibility = 'hidden'
  document.body.appendChild(el)
  const content = getComputedStyle(el, '::before').content
  el.remove()
  if (!content || content === 'none' || content === 'normal') return null
  return content.replace(/^["']|["']$/g, '')
}

export async function ensureCardFonts() {
  if (typeof document === 'undefined' || !document.fonts) return
  await Promise.allSettled([
    document.fonts.load(`700 40px ${SANS}`),
    document.fonts.load(`600 40px ${SANS}`),
    document.fonts.load(`500 40px ${SANS}`),
    document.fonts.load('40px Phosphor', ''),
  ])
}

export function spaced(ctx, text, x, y, spacing, align = 'left') {
  // Letter-spaced text; canvas letterSpacing support is still patchy.
  const chars = [...text]
  const width = chars.reduce((w, c) => w + ctx.measureText(c).width, 0) + spacing * (chars.length - 1)
  let cx = align === 'center' ? x - width / 2 : align === 'right' ? x - width : x
  const prev = ctx.textAlign
  ctx.textAlign = 'left'
  for (const c of chars) {
    ctx.fillText(c, cx, y)
    cx += ctx.measureText(c).width + spacing
  }
  ctx.textAlign = prev
  return width
}

export function fitText(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text
  let t = text
  while (t.length > 1 && ctx.measureText(t + '…').width > maxWidth) t = t.slice(0, -1)
  return t.trimEnd() + '…'
}


export function drawDuck(ctx, cx, cy, size, color) {
  // Same drawing as components/DuckIcon.vue (32×32 viewBox).
  ctx.save()
  ctx.translate(cx - size / 2, cy - size / 2)
  ctx.scale(size / 32, size / 32)
  ctx.strokeStyle = color
  ctx.fillStyle = color
  ctx.lineWidth = 1.5
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.stroke(new Path2D('M19 16.5 Q16 19 14 21'))
  ctx.beginPath(); ctx.ellipse(13, 21, 9, 6, 0, 0, Math.PI * 2); ctx.stroke()
  ctx.beginPath(); ctx.arc(22, 12, 5, 0, Math.PI * 2); ctx.stroke()
  ctx.stroke(new Path2D('M7 21.5 Q13 18.5 19 21.5'))
  ctx.stroke(new Path2D('M27 11.5 L31 12 L27 13.5'))
  ctx.beginPath(); ctx.arc(23.5, 11, 1, 0, Math.PI * 2); ctx.fill()
  ctx.restore()
}


export function drawMoodFace(ctx, cx, cy, r, mood) {
  const color = mood?.color || '#488460'
  const glyph = phosphorGlyph(mood?.icon)
  ctx.save()
  if (glyph) {
    ctx.fillStyle = color
    ctx.font = `${r * 2.2}px Phosphor`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(glyph, cx, cy)
  } else {
    ctx.strokeStyle = color
    ctx.lineWidth = 5
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke()
  }
  ctx.restore()
}

export function cardToBlob(canvas) {
  return new Promise((resolve, reject) =>
    canvas.toBlob(b => (b ? resolve(b) : reject(new Error('Could not render image'))), 'image/png'),
  )
}

export const SERIF = 'Georgia, "Iowan Old Style", "Palatino Linotype", "DejaVu Serif", serif'

// Decode a photo honouring its EXIF orientation, so phone pictures taken
// sideways are not drawn sideways.
export async function loadBitmap(blob) {
  try {
    return await createImageBitmap(blob, { imageOrientation: 'from-image' })
  } catch {
    // Some browsers reject the options bag or the format; fall back to <img>,
    // which applies EXIF orientation by default.
    const url = URL.createObjectURL(blob)
    try {
      const img = new Image()
      img.src = url
      await img.decode()
      return img
    } finally {
      URL.revokeObjectURL(url)
    }
  }
}

// Draw `img` into the box, cropped to fill it (like CSS object-fit: cover).
export function drawCover(ctx, img, x, y, w, h) {
  const iw = img.width
  const ih = img.height
  const scale = Math.max(w / iw, h / ih)
  const sw = w / scale
  const sh = h / scale
  ctx.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, x, y, w, h)
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

// Mood colour fallback when a mood has none set.
export function moodColor(mood, fallback = '#a8a29e') {
  return mood?.color || fallback
}

// Wrap `text` into lines no wider than maxWidth; returns the lines.
export function wrapLines(ctx, text, maxWidth) {
  const words = String(text).split(/\s+/).filter(Boolean)
  const lines = []
  let line = ''
  for (const w of words) {
    const next = line ? `${line} ${w}` : w
    if (line && ctx.measureText(next).width > maxWidth) {
      lines.push(line)
      line = w
    } else {
      line = next
    }
  }
  if (line) lines.push(line)
  return lines
}

// Draw wrapped text; returns the y below the last line.
export function drawWrapped(ctx, text, x, y, maxWidth, lineHeight) {
  for (const l of wrapLines(ctx, text, maxWidth)) {
    ctx.fillText(l, x, y)
    y += lineHeight
  }
  return y
}

// Largest font size (stepping down from `size`) at which text fits maxWidth.
export function fitFont(ctx, text, fontFor, size, maxWidth, min = 24) {
  let s = size
  ctx.font = fontFor(s)
  while (s > min && ctx.measureText(text).width > maxWidth) {
    s -= 4
    ctx.font = fontFor(s)
  }
  return s
}

export function brandLine(ctx, color) {
  ctx.save()
  ctx.fillStyle = color
  ctx.font = `700 34px ${SANS}`
  ctx.textBaseline = 'alphabetic'
  spaced(ctx, 'MADE WITH MOODYDUCK', CARD_W / 2, CARD_H - 70, 4, 'center')
  ctx.restore()
}

// Small spaced caps heading + big title, centred. Returns the y below.
export function cardHeading(ctx, kicker, title, { kickerColor, titleColor, y = 170, titleFont = SANS, titleSize = 104 } = {}) {
  ctx.save()
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = kickerColor
  ctx.font = `600 30px ${SANS}`
  spaced(ctx, kicker.toUpperCase(), CARD_W / 2, y, 7, 'center')
  ctx.fillStyle = titleColor
  const size = fitFont(ctx, title, s => `800 ${s}px ${titleFont}`, titleSize, CARD_W - 160)
  ctx.textAlign = 'center'
  ctx.fillText(title, CARD_W / 2, y + 20 + size)
  ctx.restore()
  return y + 20 + size
}

// A Phosphor icon in a tinted circle.
export function iconBadge(ctx, icon, cx, cy, r, color, tint = 0.16) {
  ctx.save()
  ctx.fillStyle = color
  ctx.globalAlpha = tint
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill()
  ctx.globalAlpha = 1
  const glyph = phosphorGlyph(icon)
  if (glyph) {
    ctx.font = `${Math.round(r * 1.1)}px Phosphor`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(glyph, cx, cy + 1)
  }
  ctx.restore()
}
