// Optional client-side downscaling of photos before they are encrypted and
// uploaded. Per device, on by default.

export const REDUCE_IMAGES_KEY = 'uploads:reduce-images'

// Images within both limits are uploaded untouched.
export const MAX_EDGE = 2560
export const MAX_BYTES = 2 * 1024 * 1024
const QUALITY = 0.85

// Animated or vector formats would lose content when drawn to a canvas.
const SKIP_TYPES = new Set(['image/gif', 'image/svg+xml'])

export function getReduceImages() {
  try {
    return localStorage.getItem(REDUCE_IMAGES_KEY) !== '0'
  } catch {
    return true
  }
}

export function setReduceImages(enabled) {
  try {
    localStorage.setItem(REDUCE_IMAGES_KEY, enabled ? '1' : '0')
  } catch { /* preference just won't persist */ }
}

// Target dimensions, or null when the image needs no work.
export function targetSize(width, height, bytes) {
  const edge = Math.max(width, height)
  if (edge <= MAX_EDGE && bytes <= MAX_BYTES) return null
  const scale = Math.min(1, MAX_EDGE / edge)
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

function outputType(inputType) {
  // JPEG has no alpha channel, so formats that may carry transparency go to WebP.
  return inputType === 'image/jpeg' ? 'image/jpeg' : 'image/webp'
}

function renamed(name, type) {
  const ext = type === 'image/jpeg' ? 'jpg' : type.split('/')[1]
  const base = name.includes('.') ? name.slice(0, name.lastIndexOf('.')) : name
  return `${base}.${ext}`
}

function toBlob(canvas, type) {
  return new Promise(resolve => canvas.toBlob(resolve, type, QUALITY))
}

// Returns a smaller re-encoded copy of an oversized image, or the original
// file when the setting is off, it is not a raster image, the browser cannot
// decode it (e.g. HEIC outside Safari), or re-encoding would not save space.
// Re-encoding also drops embedded metadata such as EXIF GPS coordinates.
export async function prepareImageUpload(file) {
  if (!getReduceImages()) return file
  if (!file.type?.startsWith('image/') || SKIP_TYPES.has(file.type)) return file

  let bitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    return file
  }
  try {
    const size = targetSize(bitmap.width, bitmap.height, file.size)
    if (!size) return file

    const canvas = document.createElement('canvas')
    canvas.width = size.width
    canvas.height = size.height
    const ctx = canvas.getContext('2d')
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(bitmap, 0, 0, size.width, size.height)

    const blob = await toBlob(canvas, outputType(file.type))
    canvas.width = canvas.height = 0
    if (!blob || blob.size >= file.size) return file
    // Browsers without a WebP encoder fall back to PNG; blob.type is what we got.
    return new File([blob], renamed(file.name, blob.type), { type: blob.type, lastModified: file.lastModified })
  } catch {
    return file
  } finally {
    bitmap.close()
  }
}
