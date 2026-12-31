import { link, mkdtemp, rm, symlink, truncate, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { mediaResponse, validateMedia } from '../src/main/inspiration/media'

let folder: string

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'studio-media-'))
})

afterEach(async () => {
  await rm(folder, { recursive: true, force: true })
})

async function save(name: string, buffer: Buffer) {
  const path = join(folder, name)
  await writeFile(path, buffer)
  return path
}

function request(init?: RequestInit) {
  return new Request('studio://app/inspiration/item', init)
}

const gif = Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==', 'base64')
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
)
// Minimal headers for testing container recognition independently of playback.
const jpeg = Buffer.from('ffd8ffe000041234ffc0000b080002000101011100ffd9', 'hex')
const webp = Buffer.from('5249464612000000574542505650384c050000002f0000000000', 'hex')
const webm = Buffer.from('1a45dfa3874282847765626d18538067ff', 'hex')
const mp4 = Buffer.from('000000146674797069736f6d0000020069736f6d000000086d646174', 'hex')

it.each([
  ['file.PNG', png, 'image/png', 'Image'],
  ['file.JPG', jpeg, 'image/jpeg', 'Image'],
  ['file.jpeg', jpeg, 'image/jpeg', 'Image'],
  ['file.webp', webp, 'image/webp', 'Image'],
  ['file.gif', gif, 'image/gif', 'GIF'],
  ['file.mp4', mp4, 'video/mp4', 'Video'],
  ['file.webm', webm, 'video/webm', 'Video'],
] as const)('validates %s and streams its original bytes with a fixed MIME type', async (name, bytes, mime, kind) => {
  const path = await save(name, bytes)
  expect(await validateMedia(path)).toEqual({ kind, mime, ext: name.slice(4).toLowerCase() })
  const response = await mediaResponse(path, request(), mime)
  expect(response.status).toBe(200)
  expect(response.headers.get('content-type')).toBe(mime)
  expect(response.headers.get('x-content-type-options')).toBe('nosniff')
  expect(Buffer.from(await response.arrayBuffer())).toEqual(bytes)
})

it('rejects spoofed content, oversized dimensions, missing files and edited containers on reread', async () => {
  const wide = Buffer.from(gif)
  wide.writeUInt16LE(20000, 6)
  const wrong = await save('wrong.jpg', png)
  const clips = [
    await save('missing-frame.jpeg', jpeg.subarray(0, 12)),
    await save('html.png', Buffer.from('<html>hello world</html>')),
    await save('camera.mp4', mp4.subarray(0, 16)),
    await save('wrong.webp', webp.subarray(0, 23)),
    await save('wide.gif', wide),
    await save('x.svg', png),
    join(folder, 'missing.png'),
    folder, wrong, 'local.gif',
  ]
  for (const path of clips) {
    await expect(validateMedia(path)).rejects.toThrow('Choose a local')
    expect((await mediaResponse(path, request(), 'image/jpeg')).status).toBe(404)
  }
  const valid = await save('valid.gif', gif)
  expect((await mediaResponse(valid, request(), 'text/html')).status).toBe(404)
  expect((await mediaResponse(valid, request({ method: 'POST' }), 'image/gif')).status).toBe(405)
  await writeFile(valid, Buffer.alloc(64))
  expect((await mediaResponse(valid, request(), 'image/gif')).status).toBe(404)
})

it('never accepts redirected or multiply linked files, or images above the limit', async () => {
  const file = await save('valid.gif', gif)
  const alias = join(folder, 'alias.gif')
  await link(file, alias)
  await expect(validateMedia(alias)).rejects.toThrow('Choose a local')
  await rm(alias)
  const indirect = join(folder, 'redirected')
  await symlink(folder, indirect, 'junction')
  await expect(validateMedia(join(indirect, 'valid.gif'))).rejects.toThrow('Choose a local')
  await rm(indirect)
  await truncate(file, 64 * 1024 ** 2 + 1)
  await expect(validateMedia(file)).rejects.toThrow('Choose a local')
})

it.each([
  ['bytes=0-0', 0, 0],
  ['bytes=4-7', 4, 7],
  ['bytes=12-', 12, mp4.length - 1],
  ['bytes=-3', mp4.length - 3, mp4.length - 1],
  ['bytes=9-999', 9, mp4.length - 1],
] as const)('supports seeking via %s and HEAD without reading the entire video', async (Range, start, end) => {
  const path = await save('test.mp4', mp4)
  for (const method of ['GET', 'HEAD']) {
    const response = await mediaResponse(path, request({ method, headers: { Range } }), 'video/mp4')
    expect(response.status).toBe(206)
    expect(response.headers.get('accept-ranges')).toBe('bytes')
    expect(response.headers.get('content-range')).toBe('bytes ' + start + '-' + end + '/' + mp4.length)
    expect(response.headers.get('content-length')).toBe(String(end - start + 1))
    if (method === 'HEAD') expect(response.body).toBeNull()
    else expect(Buffer.from(await response.arrayBuffer())).toEqual(mp4.subarray(start, end + 1))
  }
})

it('rejects unsatisfiable, invalid and multipart ranges', async () => {
  const path = await save('test.webm', webm)
  for (const Range of ['bytes=100-', 'bytes=-', 'bytes=4-2', 'bytes=-0', 'bytes=0-2,6-9', 'rows=1-2']) {
    const response = await mediaResponse(path, request({ headers: { Range } }), 'video/webm')
    expect(response.status).toBe(416)
    expect(response.headers.get('content-range')).toBe('bytes */' + webm.length)
    expect(response.body).toBeNull()
  }
})

it('limits read-ahead and respects cancellation and aborted requests', async () => {
  const path = await save('test.mp4', mp4)
  await truncate(path, 1024 * 1024)
  const first = await mediaResponse(path, request(), 'video/mp4')
  const reader = first.body!.getReader()
  expect((await reader.read()).value?.length).toBe(128 * 1024)
  await reader.cancel()
  expect((await reader.read()).done).toBe(true)
  const abort = new AbortController()
  const signal = abort.signal
  const second = await mediaResponse(path, request({ signal }), 'video/mp4')
  abort.abort()
  await expect(second.arrayBuffer()).rejects.toThrow('stopped')
  expect((await mediaResponse(path, request({ signal }), 'video/mp4')).status).toBe(404)
})
