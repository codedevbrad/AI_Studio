import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, onTestFinished } from 'vitest'
import { preview } from '../src/main/game-build/preview'
import { readStaticMesh } from '../src/shared/game-glb'
import type { Project } from '../src/shared/projects'

async function fixture() {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'studio-view-')))
  onTestFinished(() => rm(root, { recursive: true, force: true, maxRetries: 3 }))
  const game: Project = {
    id: 'fixture',
    name: 'Preview',
    kind: 'workspace',
    archived: false,
    root,
    descriptor: null,
    paths: {},
    artwork: null,
    description: '',
    engine: null,
    gitIssue: null,
    createdAt: '',
    updatedAt: '',
    lastOpenedAt: null,
  }
  return async (file: string, bytes: Buffer) => {
    await writeFile(join(root, file), bytes)
    return preview(game, file)
  }
}

it('accepts a wide scene with many IDAT chunks and still checks later chunk integrity', async () => {
  const send = await fixture()
  const scene = await readFile('docs/design/studiofeel/attic-studio.png')
  expect((await send('Scene.png', scene)).kind).toBe('image')
  scene[scene.length - 18] = scene[scene.length - 18]! ^ 1
  await expect(send('Damaged.png', scene)).rejects.toThrow()
})

function triangle(overrides: Record<string, unknown> = {}) {
  const spec = {
    asset: { version: '2.0' },
    buffers: [{ byteLength: 39 }],
    bufferViews: [
      { buffer: 0, byteLength: 36 },
      { buffer: 0, byteOffset: 36, byteLength: 3 },
    ],
    accessors: [
      { bufferView: 0, type: 'VEC3', componentType: 5126, count: 3 },
      { bufferView: 1, type: 'SCALAR', componentType: 5121, count: 3 },
    ],
    materials: [{ pbrMetallicRoughness: { baseColorFactor: [1, 0, 0, 1] } }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0 }] }],
    nodes: [
      { children: [1], translation: [1, 0, 0] },
      { mesh: 0, scale: [2, 2, 2] },
    ],
    scenes: [{ nodes: [0] }],
    ...overrides,
  }
  const json = Buffer.from(JSON.stringify(spec))
  const padded = Math.ceil(json.length / 4) * 4
  const start = 28 + padded
  const bytes = Buffer.alloc(start + 40)
  bytes.write('glTF')
  bytes.writeUInt32LE(2, 4)
  bytes.writeUInt32LE(bytes.length, 8)
  bytes.writeUInt32LE(padded, 12)
  bytes.write('JSON', 16)
  bytes.fill(32, 20, 20 + padded)
  json.copy(bytes, 20)
  bytes.writeUInt32LE(40, start - 8)
  bytes.write('BIN', start - 4)
  bytes.writeFloatLE(1, start + 12)
  bytes.writeFloatLE(1, start + 28)
  bytes.set([0, 1, 2], start + 36)
  return bytes
}

it('previews a local static GLB and composes transforms and material colour', async () => {
  const send = await fixture()
  const result = await send('Cabin.glb', triangle())
  expect(result.kind).toBe('glb')
  expect(readStaticMesh(result.data)).toEqual([
    { a: [1, 0, 0], b: [3, 0, 0], c: [1, 2, 0], colour: [255, 0, 0] },
  ])
  const copy = triangle({ nodes: [{ mesh: 0, rotation: [0, 0, 1, 0] }] })
  expect(readStaticMesh(copy)[0]!.b).toEqual([-1, 0, 0])
})

it('rejects hostile meshes, invalid indices, bad positions, cycles and external resources', async () => {
  const send = await fixture()
  const invalidIndex = triangle()
  invalidIndex[invalidIndex.length - 2] = 3
  const infinite = triangle()
  infinite.writeFloatLE(Infinity, infinite.length - 40)
  for (const data of [
    invalidIndex,
    infinite,
    triangle().subarray(0, 4),
    triangle({ scenes: [{ nodes: [99] }] }),
    triangle({ nodes: [{ children: [0] }] }),
    triangle({ nodes: [{ mesh: 0, translation: [Number.MAX_VALUE, 0, 0] }] }),
    triangle({
      meshes: [{ primitives: Array(101).fill({ attributes: { POSITION: 0 } }) }],
      nodes: Array(300).fill({ mesh: 0 }),
      scenes: [{ nodes: Array.from({ length: 300 }, (_, i) => i) }],
    }),
    triangle({ bufferViews: [{ buffer: 0, byteLength: 4000 }] }),
    triangle({ accessors: [{ count: 999999, componentType: 5126, type: 'VEC3', bufferView: 0 }] }),
    triangle({ buffers: [{ byteLength: 39, uri: 'file:///private' }] }),
    triangle({ images: [{ uri: 'https://example.invalid/texture.png' }] }),
    triangle({ extensionsRequired: ['KHR_draco_mesh_compression'] }),
  ])
    await expect(send('Invalid.glb', data)).rejects.toThrow('static GLB')
})

it('accepts raster images and short PCM audio without interpreting executable formats', async () => {
  const send = await fixture()
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    'base64',
  )
  expect((await send('Pixel.png', png)).kind).toBe('image')
  const jpeg = Buffer.from(
    '/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCAABAAEDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD8qqKKKAP/2Q==',
    'base64',
  )
  expect((await send('Pixel.jpg', jpeg)).mime).toBe('image/jpeg')
  const wave = Buffer.from(
    '524946462600000057415645666d74201000000001000100401f0000401f00000100080064617461020000008080',
    'hex',
  )
  expect((await send('Sound.wav', wave)).kind).toBe('audio')
  wave.writeUInt32LE(0xffffffff, 40)
  await expect(send('Sound.wav', wave)).rejects.toThrow()
  png.writeUInt32BE(60000, 16)
  await expect(send('Huge.png', png)).rejects.toThrow()
  await expect(send('Bad.jpg', jpeg.subarray(0, 30))).rejects.toThrow()
  await expect(send('Script.png', Buffer.from('<svg onload="alert(1)"/>'))).rejects.toThrow()
  await expect(send('Model.blend', triangle())).rejects.toThrow()
  await expect(send('Oversized.glb', Buffer.alloc(12 * 1024 * 1024 + 1))).rejects.toThrow()
})
