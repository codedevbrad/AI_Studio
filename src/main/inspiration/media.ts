import { lstat, open, realpath, type FileHandle } from 'node:fs/promises'
import { extname, isAbsolute, relative, resolve } from 'node:path'

const imageLimit = 64 * 1024 ** 2
const videoLimit = 2 * 1024 ** 3
const unavailable = 'Choose a local PNG, JPEG, WebP or GIF up to 64 MiB, or MP4 or WebM up to 2 GiB.'

function dimensions(width: number, height: number) {
  return width > 0 && height > 0 && width <= 16384 && height <= 16384 && width * height <= 64_000_000
}

// Skip variable-length JPEG metadata. Stop at the first supported frame header.
function jpeg(header: Buffer) {
  if (header.readUInt16BE(0) !== 0xffd8) return false
  let pos = 2
  while (pos + 9 <= header.length && header[pos++] === 0xff) {
    while (header[pos] === 0xff) pos++
    const marker = header[pos++]
    const length = header.readUInt16BE(pos)
    if (length < 2 || pos + length > header.length) return false
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2)
      return length >= 8 && dimensions(header.readUInt16BE(pos + 5), header.readUInt16BE(pos + 3))
    if (marker === 0xda || marker === 0xd9) break
    pos += length
  }
  return false
}

function webp(header: Buffer, size: number) {
  if (header.toString('latin1', 0, 4) !== 'RIFF' || header.readUInt32LE(4) + 8 !== size ||
      header.toString('latin1', 8, 12) !== 'WEBP' || header.readUInt32LE(16) + 20 > size) return false
  switch (header.toString('latin1', 12, 16)) {
    case 'VP8 ':
      return header.readUIntBE(23, 3) === 0x9d012a &&
        dimensions(header.readUInt16LE(26) & 0x3fff, header.readUInt16LE(28) & 0x3fff)
    case 'VP8L': {
      const packed = header.readUInt32LE(21)
      return header[20] === 0x2f && dimensions(1 + (packed & 0x3fff), 1 + ((packed >>> 14) & 0x3fff))
    }
    case 'VP8X':
      return dimensions(1 + header.readUIntLE(24, 3), 1 + header.readUIntLE(27, 3))
    default: return false
  }
}

// Identify the container before handing any bytes to Chromium. Codec support
// and decoding errors are handled by the viewer.
function identify(ext: string, header: Buffer, size: number) {
  switch (ext) {
    case '.png':
      if (size >= 45 && header.toString('hex', 0, 16) === '89504e470d0a1a0a0000000d49484452' &&
          dimensions(header.readUInt32BE(16), header.readUInt32BE(20))) return 'image/png'
      break
    case '.jpg':
    case '.jpeg':
      if (jpeg(header)) return 'image/jpeg'
      break
    case '.webp':
      if (webp(header, size)) return 'image/webp'
      break
    case '.gif':
      if (size >= 24 && /^GIF8[79]a$/.test(header.toString('latin1', 0, 6)) &&
          dimensions(header.readUInt16LE(6), header.readUInt16LE(8))) return 'image/gif'
      break
    case '.mp4': {
      const box = header.readUInt32BE(0)
      if (box >= 16 && box + 8 <= size && header.toString('latin1', 4, 8) === 'ftyp' &&
          /^(isom|iso[2-9]|mp4[12]|avc1|av01|M4V |dash|hvc1|MSNV)$/.test(header.toString('latin1', 8, 12)))
        return 'video/mp4'
      break
    }
    case '.webm':
      if (header.readUInt32BE(0) === 0x1a45dfa3 && header.includes(Buffer.from('4282847765626d', 'hex')))
        return 'video/webm'
  }
  throw new Error(unavailable)
}

async function inspect(path: string) {
  const ext = extname(path).toLowerCase()
  const limit = ext === '.mp4' || ext === '.webm' ? videoLimit : imageLimit
  if (!isAbsolute(path) || /^[\\/]{2}/.test(path) ||
      (process.platform === 'win32' && (!/^[a-z]:[\\/]/i.test(path) || path.slice(2).includes(':'))))
    throw new Error(unavailable)
  const before = await lstat(path, { bigint: true })
  if (!before.isFile() || before.nlink !== 1n || before.size < 12n || before.size > limit ||
      relative(resolve(path), await realpath(path)) !== '') throw new Error(unavailable)
  const file = await open(path, 'r')
  try {
    const stat = await file.stat({ bigint: true })
    if (stat.dev !== before.dev || stat.ino !== before.ino || stat.size !== before.size ||
        !stat.isFile() || stat.nlink !== 1n) throw new Error(unavailable)
    const size = Number(stat.size)
    const header = Buffer.alloc(Math.min(size, ext === '.jpg' || ext === '.jpeg' ? 256 * 1024 : 4096))
    const { bytesRead } = await file.read(header, 0, header.length, 0)
    const mime = identify(ext, header.subarray(0, bytesRead), size)
    const kind = mime.startsWith('video/') ? 'Video' : mime === 'image/gif' ? 'GIF' : 'Image'
    return { file, size, info: { ext, mime, kind } as const }
  } catch (error) {
    await file.close()
    throw error
  }
}

export async function validateMedia(path: string) {
  try {
    const { info, file } = await inspect(path)
    await file.close()
    return info
  } catch {
    throw new Error(unavailable)
  }
}

function byteRange(value: string | null, size: number) {
  if (value === null) return { from: 0, to: size - 1 }
  const match = /^bytes=(\d*)-(\d*)$/i.exec(value)
  if (!match || (!match[1] && !match[2])) return null
  const from = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]))
  const to = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1
  return from <= to ? { from, to } : null
}

// Reuse the validated handle and read one bounded chunk per pull. A seek
// cancels the previous request, even when Chromium stops reading mid-file.
function body(file: FileHandle, signal: AbortSignal, from: number, to: number) {
  let position = from
  let closed = false
  let abort: () => void
  function close() {
    if (closed) return
    closed = true
    signal.removeEventListener('abort', abort)
    return file.close().catch(() => {})
  }
  return new ReadableStream<Uint8Array>({
    start(controller) {
      abort = () => {
        controller.error(new Error('Media request stopped.'))
        void close()
      }
      if (signal.aborted) abort()
      else signal.addEventListener('abort', abort, { once: true })
    },
    async pull(controller) {
      try {
        const bytes = new Uint8Array(Math.min(128 * 1024, to - position + 1))
        const { bytesRead } = await file.read(bytes, 0, bytes.length, position)
        if (closed) return
        if (!bytesRead) throw new Error('Unexpected end of media.')
        position += bytesRead
        controller.enqueue(bytes.subarray(0, bytesRead))
        if (position > to) {
          controller.close()
          await close()
        }
      } catch {
        controller.error(new Error('Could not read media.'))
        await close()
      }
    },
    cancel: close,
  })
}

export async function mediaResponse(path: string, request: Request, mime: string): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD')
    return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } })
  const media = await inspect(path).catch(() => null)
  if (!media) return new Response(null, { status: 404 })
  const { file, info, size } = media
  let streaming = false
  try {
    if (info.mime !== mime || request.signal.aborted) return new Response(null, { status: 404 })
    const value = request.headers.get('range')
    const range = byteRange(value, size)
    if (!range) return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + size } })
    const { from, to } = range
    const headers = new Headers({
      'Content-Type': mime,
      'Content-Length': String(to - from + 1),
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    })
    if (value) headers.set('Content-Range', 'bytes ' + from + '-' + to + '/' + size)
    const data = request.method === 'HEAD' ? null : body(file, request.signal, from, to)
    const response = new Response(data, { status: value ? 206 : 200, headers })
    streaming = data !== null
    return response
  } finally {
    if (!streaming) await file.close()
  }
}
