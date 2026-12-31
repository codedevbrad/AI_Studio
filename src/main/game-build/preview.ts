import { extname } from 'node:path'
import { crc32 } from 'node:zlib'
import { readStaticMesh } from '../../shared/game-glb'
import type { GamePreview } from '../../shared/game-preview'
import type { Project } from '../../shared/projects'
import { readGameBytes } from './catalog'

const maxBytes = 12 * 1024 * 1024

function dimensions(width: number, height: number) {
  return width > 0 && height > 0 && width <= 8192 && height <= 8192 && width * height <= 16_777_216
}

// Check dimensions and container boundaries before allowing the browser to
// decode a local image. No SVG, HTML or animated formats.
function png(data: Buffer) {
  if (
    data.toString('hex', 0, 8) !== '89504e470d0a1a0a' ||
    data.readUInt32BE(8) !== 13 ||
    data.toString('latin1', 12, 16) !== 'IHDR' ||
    !dimensions(data.readUInt32BE(16), data.readUInt32BE(20))
  )
    return false
  let pixels = false
  // Some renderers emit one IDAT per 4 KiB. A valid 12 MiB still can
  // have over 3,000 chunks. Keep the tighter ceiling for non-pixel data.
  let metadata = 0
  for (let offset = 8, count = 0; offset + 12 <= data.length && count < 4096; count++) {
    const end = offset + 8 + data.readUInt32BE(offset)
    const type = data.toString('latin1', offset + 4, offset + 8)
    if (
      end + 4 > data.length ||
      (type !== 'IDAT' && ++metadata > 512) ||
      (offset !== 8 && type === 'IHDR') ||
      type === 'acTL' ||
      crc32(data.subarray(offset + 4, end)) !== data.readUInt32BE(end)
    )
      return false
    if (type === 'IDAT' && end > offset + 8) pixels = true
    if (type === 'IEND') return pixels && end === offset + 8 && end + 4 === data.length
    offset = end + 4
  }
  return false
}

function jpeg(data: Buffer) {
  if (data.readUInt16BE(0) !== 0xffd8 || data.readUInt16BE(data.length - 2) !== 0xffd9) return false
  let frame = false
  let offset = 2
  for (let count = 0; offset + 4 < data.length && count < 512; count++) {
    if (data[offset++] !== 0xff) return false
    while (data[offset] === 0xff) offset++
    const marker = data[offset++]
    const size = data.readUInt16BE(offset)
    if (size < 2 || offset + size > data.length - 2) return false
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      if (
        frame ||
        size < 8 ||
        !dimensions(data.readUInt16BE(offset + 5), data.readUInt16BE(offset + 3))
      )
        return false
      frame = true
    }
    if (marker === 0xda) return frame && size >= 6 && offset + size < data.length - 2
    offset += size
  }
  return false
}

function wave(data: Buffer) {
  if (
    data.toString('latin1', 0, 4) !== 'RIFF' ||
    data.readUInt32LE(4) + 8 !== data.length ||
    data.toString('latin1', 8, 12) !== 'WAVE'
  )
    return false
  let frameBytes = 0
  let payload = 0
  let offset = 12
  for (let count = 0; offset + 8 <= data.length && count < 128; count++) {
    const chunk = data.toString('latin1', offset, offset + 4)
    const size = data.readUInt32LE(offset + 4)
    offset += 8
    if (offset + size > data.length) return false
    if (chunk === 'fmt ') {
      if (frameBytes || size < 16) return false
      const format = data.readUInt16LE(offset)
      const channels = data.readUInt16LE(offset + 2)
      const rate = data.readUInt32LE(offset + 4)
      const bits = data.readUInt16LE(offset + 14)
      if (!(format === 1 && [8, 16, 24, 32].includes(bits)) && !(format === 3 && bits === 32))
        return false
      frameBytes = (channels * bits) / 8
      if (
        channels < 1 ||
        channels > 2 ||
        rate < 8000 ||
        rate > 192000 ||
        frameBytes !== data.readUInt16LE(offset + 12) ||
        frameBytes * rate !== data.readUInt32LE(offset + 8)
      )
        return false
    }
    if (chunk === 'data') {
      if (payload || !frameBytes || !size || size % frameBytes !== 0) return false
      payload = size
    }
    offset += size + (size % 2)
  }
  return offset === data.length && payload > 0
}

export async function preview(project: Project, path: string): Promise<GamePreview> {
  const data = await readGameBytes(project, path, maxBytes)
  try {
    const extension = extname(path).toLowerCase()
    if (extension === '.png' && png(data)) return { kind: 'image', data, mime: 'image/png' }
    if ((extension === '.jpg' || extension === '.jpeg') && jpeg(data))
      return { kind: 'image', data, mime: 'image/jpeg' }
    if (extension === '.wav' && wave(data)) return { kind: 'audio', data, mime: 'audio/wav' }
    if (extension === '.glb') {
      readStaticMesh(data)
      return { kind: 'glb', data, mime: 'model/gltf-binary' }
    }
  } catch {
    // Decoder errors may contain user data.
  }
  throw new Error('Choose a valid PNG, JPEG, PCM WAV or self-contained static GLB up to 12 MiB.')
}
