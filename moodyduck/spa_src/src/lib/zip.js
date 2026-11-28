// Minimal ZIP support for backups: an uncompressed (STORE) writer that builds
// a Blob from parts, and a reader that works on Blob slices so large archives
// never have to be loaded into memory at once. No ZIP64, so archives and
// entries are limited to 4 GiB.

const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()

export function crc32(bytes) {
  let c = 0xffffffff
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function dosDateTime(date) {
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1)
  const day = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate()
  return { time, day }
}

const LIMIT = 0xffffffff

export class ZipWriter {
  constructor() {
    this.parts = []
    this.central = []
    this.offset = 0
    this.names = new Set()
  }

  // data: Uint8Array or ArrayBuffer
  add(name, data) {
    if (this.names.has(name)) throw new Error(`Duplicate zip entry: ${name}`)
    this.names.add(name)
    const bytes = data instanceof Uint8Array ? data : new Uint8Array(data)
    if (bytes.length >= LIMIT || this.offset >= LIMIT) throw new Error('Archive too large (4 GiB limit)')
    const nameBytes = new TextEncoder().encode(name)
    const crc = crc32(bytes)
    const { time, day } = dosDateTime(new Date())

    const local = new DataView(new ArrayBuffer(30))
    local.setUint32(0, 0x04034b50, true)
    local.setUint16(4, 20, true)
    local.setUint16(6, 0x0800, true) // UTF-8 names
    local.setUint16(8, 0, true) // STORE
    local.setUint16(10, time, true)
    local.setUint16(12, day, true)
    local.setUint32(14, crc, true)
    local.setUint32(18, bytes.length, true)
    local.setUint32(22, bytes.length, true)
    local.setUint16(26, nameBytes.length, true)
    local.setUint16(28, 0, true)

    const cen = new DataView(new ArrayBuffer(46))
    cen.setUint32(0, 0x02014b50, true)
    cen.setUint16(4, 20, true)
    cen.setUint16(6, 20, true)
    cen.setUint16(8, 0x0800, true)
    cen.setUint16(10, 0, true)
    cen.setUint16(12, time, true)
    cen.setUint16(14, day, true)
    cen.setUint32(16, crc, true)
    cen.setUint32(20, bytes.length, true)
    cen.setUint32(24, bytes.length, true)
    cen.setUint16(28, nameBytes.length, true)
    cen.setUint32(42, this.offset, true)

    // Wrapping each entry in its own Blob lets the browser move it out of the
    // JS heap (to disk for large archives) instead of holding every buffer.
    this.parts.push(new Blob([local.buffer, nameBytes, bytes]))
    this.central.push(cen.buffer, nameBytes)
    this.offset += 30 + nameBytes.length + bytes.length
  }

  toBlob(type = 'application/zip') {
    const cdSize = this.central.reduce((n, p) => n + p.byteLength, 0)
    const count = this.names.size
    if (count > 0xffff) throw new Error('Too many entries for a non-ZIP64 archive')
    const end = new DataView(new ArrayBuffer(22))
    end.setUint32(0, 0x06054b50, true)
    end.setUint16(8, count, true)
    end.setUint16(10, count, true)
    end.setUint32(12, cdSize, true)
    end.setUint32(16, this.offset, true)
    return new Blob([...this.parts, ...this.central, end.buffer], { type })
  }
}

async function readSlice(blob, start, end) {
  return new DataView(await blob.slice(start, end).arrayBuffer())
}

// Returns { names, read(name) -> Promise<Uint8Array> } for a zip Blob/File.
export async function openZip(blob) {
  const tailLen = Math.min(blob.size, 22 + 0xffff)
  const tail = await readSlice(blob, blob.size - tailLen, blob.size)
  let eocd = -1
  for (let i = tail.byteLength - 22; i >= 0; i--) {
    if (tail.getUint32(i, true) === 0x06054b50) { eocd = i; break }
  }
  if (eocd < 0) throw new Error('Not a zip file')
  const count = tail.getUint16(eocd + 10, true)
  const cdSize = tail.getUint32(eocd + 12, true)
  const cdOffset = tail.getUint32(eocd + 16, true)
  const cd = await readSlice(blob, cdOffset, cdOffset + cdSize)

  const entries = new Map()
  let p = 0
  for (let i = 0; i < count; i++) {
    if (cd.getUint32(p, true) !== 0x02014b50) throw new Error('Corrupt zip directory')
    const method = cd.getUint16(p + 10, true)
    const compSize = cd.getUint32(p + 20, true)
    const size = cd.getUint32(p + 24, true)
    const nameLen = cd.getUint16(p + 28, true)
    const extraLen = cd.getUint16(p + 30, true)
    const commentLen = cd.getUint16(p + 32, true)
    const localOffset = cd.getUint32(p + 42, true)
    const name = new TextDecoder().decode(new Uint8Array(cd.buffer, cd.byteOffset + p + 46, nameLen))
    entries.set(name, { method, compSize, size, localOffset })
    p += 46 + nameLen + extraLen + commentLen
  }

  async function read(name) {
    const e = entries.get(name)
    if (!e) throw new Error(`Missing zip entry: ${name}`)
    const local = await readSlice(blob, e.localOffset, e.localOffset + 30)
    if (local.getUint32(0, true) !== 0x04034b50) throw new Error('Corrupt zip entry')
    const start = e.localOffset + 30 + local.getUint16(26, true) + local.getUint16(28, true)
    const raw = blob.slice(start, start + e.compSize)
    if (e.method === 0) return new Uint8Array(await raw.arrayBuffer())
    if (e.method === 8) {
      const stream = raw.stream().pipeThrough(new DecompressionStream('deflate-raw'))
      return new Uint8Array(await new Response(stream).arrayBuffer())
    }
    throw new Error(`Unsupported zip compression method ${e.method}`)
  }

  return { names: [...entries.keys()], has: name => entries.has(name), read }
}
