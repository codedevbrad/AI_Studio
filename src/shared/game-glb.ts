// A geometry-only GLB 2.0 reader. It never resolves URIs, executes extensions
// or decodes embedded textures. All offsets are relative to this file's BIN.
type ObjectData = Record<string, unknown>
type Point = [number, number, number]
export interface StaticTriangle {
  a: Point
  b: Point
  c: Point
  colour: Point
}

function check(ok: unknown): asserts ok {
  if (!ok) throw new Error('Unsupported or invalid static GLB.')
}

function object(value: unknown): ObjectData {
  check(value !== null && typeof value === 'object' && !Array.isArray(value))
  return value as ObjectData
}

function list(value: unknown): unknown[] {
  check(Array.isArray(value) && value.length <= 4096)
  return value
}

function integer(value: unknown) {
  check(typeof value === 'number' && Number.isSafeInteger(value) && value >= 0)
  return value
}

function item(array: unknown, index: unknown) {
  return object(list(array)[integer(index)])
}

function vector(value: unknown, defaults: number[]): number[] {
  if (value === undefined) return defaults
  check(Array.isArray(value) && value.length === defaults.length && value.every(Number.isFinite))
  return value
}

// Column-major matrices. Apply local scale, quaternion rotation and translation.
const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]

function transform(node: ObjectData, parent: number[]) {
  let matrix = vector(node.matrix, identity)
  if (node.matrix !== undefined) {
    check(!node.rotation && !node.scale && !node.translation)
    check(matrix[3] === 0 && matrix[7] === 0 && matrix[11] === 0 && matrix[15] === 1)
  } else {
    const [x, y, z, w] = vector(node.rotation, [0, 0, 0, 1]) as [number, number, number, number]
    const [sx, sy, sz] = vector(node.scale, [1, 1, 1]) as Point
    const [tx, ty, tz] = vector(node.translation, [0, 0, 0]) as Point
    check(Math.abs(Math.hypot(x, y, z, w) - 1) < 0.001)
    matrix = [
      (1 - 2 * y * y - 2 * z * z) * sx,
      (2 * x * y + 2 * z * w) * sx,
      (2 * x * z - 2 * y * w) * sx,
      0,
      (2 * x * y - 2 * z * w) * sy,
      (1 - 2 * x * x - 2 * z * z) * sy,
      (2 * y * z + 2 * x * w) * sy,
      0,
      (2 * x * z + 2 * y * w) * sz,
      (2 * y * z - 2 * x * w) * sz,
      (1 - 2 * x * x - 2 * y * y) * sz,
      0,
      tx,
      ty,
      tz,
      1,
    ]
  }
  return identity.map((_, i) => {
    let sum = 0
    for (let k = 0; k < 4; k++) sum += parent[(i % 4) + k * 4]! * matrix[i - (i % 4) + k]!
    check(Number.isFinite(sum) && Math.abs(sum) < 1e9)
    return sum
  })
}

function section(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const uint = (offset: number) => view.getUint32(offset, true)
  check(
    view.byteLength >= 32 && uint(0) === 0x46546c67 && uint(4) === 2 && uint(8) === view.byteLength,
  )
  const length = uint(12)
  const start = 20 + length
  check(length % 4 === 0 && length <= 1024 * 1024 && uint(16) === 0x4e4f534a)
  check(start + 8 <= view.byteLength && uint(start + 4) === 0x004e4942)
  const binLength = uint(start)
  check(binLength % 4 === 0 && start + 8 + binLength === view.byteLength)
  const json = new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(20, start))
  const gltf = object(
    JSON.parse(json, (key, value: unknown) => {
      check(key !== 'uri')
      return value
    }),
  )
  check(object(gltf.asset).version === '2.0' && !list(gltf.extensionsRequired ?? []).length)
  check(list(gltf.buffers).length === 1)
  const used = integer(item(gltf.buffers, 0).byteLength)
  check(used <= binLength && used + 3 >= binLength)
  return { gltf, data: new DataView(bytes.buffer, bytes.byteOffset + start + 8, used) }
}

function accessor(gltf: ObjectData, data: DataView, index: unknown, positions: boolean) {
  const input = item(gltf.accessors, index)
  check(!input.sparse && !input.normalized)
  const type = integer(input.componentType)
  if (positions) check(input.type === 'VEC3' && type === 5126)
  else check(input.type === 'SCALAR' && [5121, 5123, 5125].includes(type))
  const block = item(gltf.bufferViews, input.bufferView)
  check(block.buffer === 0)
  const start = integer(block.byteOffset ?? 0),
    length = integer(block.byteLength)
  const offset = integer(input.byteOffset ?? 0),
    count = integer(input.count)
  const component = type === 5121 ? 1 : type === 5123 ? 2 : 4
  const size = positions ? 12 : component
  const stride = integer(block.byteStride ?? size)
  check(count > 0 && start + length <= data.byteLength && (start + offset) % component === 0)
  check(stride >= size && stride <= 252 && stride % component === 0)
  check(offset + (count - 1) * stride + size <= length)
  return { count, type, base: start + offset, stride }
}

export function readStaticMesh(bytes: Uint8Array): StaticTriangle[] {
  const { gltf, data } = section(bytes)
  const triangles: StaticTriangle[] = []
  let vertexCount = 0
  const seen = new Set<number>()
  function primitive(input: ObjectData, matrix: number[]) {
    check((input.mode ?? 4) === 4 && !input.targets)
    const position = accessor(gltf, data, object(input.attributes).POSITION, true)
    const indices = input.indices === undefined ? null : accessor(gltf, data, input.indices, false)
    const count = indices?.count ?? position.count
    vertexCount += position.count
    check(vertexCount <= 100_000 && count % 3 === 0 && triangles.length + count / 3 <= 30_000)
    let colour: Point = [167, 182, 176]
    if (input.material !== undefined) {
      const material = item(gltf.materials, input.material)
      const pbr = object(material.pbrMetallicRoughness ?? {})
      const values = vector(pbr.baseColorFactor, [1, 1, 1, 1])
      check(values.every((n) => n >= 0 && n <= 1))
      colour = values.slice(0, 3).map((n) => Math.round(255 * n ** (1 / 2.2))) as Point
    }
    const points: Point[] = []
    for (let i = 0; i < position.count; i++) {
      const p = position.base + i * position.stride
      const x = data.getFloat32(p, true),
        y = data.getFloat32(p + 4, true),
        z = data.getFloat32(p + 8, true)
      const point = [0, 1, 2].map(
        (j) => matrix[j]! * x + matrix[j + 4]! * y + matrix[j + 8]! * z + matrix[j + 12]!,
      ) as Point
      check(point.every((v) => Number.isFinite(v) && Math.abs(v) < 1e9))
      points.push(point)
    }
    function vertex(i: number): Point {
      let id = i
      if (indices) {
        const p = indices.base + i * indices.stride
        id =
          indices.type === 5121
            ? data.getUint8(p)
            : indices.type === 5123
              ? data.getUint16(p, true)
              : data.getUint32(p, true)
      }
      check(id < points.length)
      return points[id]!
    }
    for (let i = 0; i < count; i += 3)
      triangles.push({ a: vertex(i), b: vertex(i + 1), c: vertex(i + 2), colour })
  }
  function visit(index: unknown, parent: number[], depth: number) {
    const id = integer(index)
    check(!seen.has(id) && depth < 48)
    seen.add(id)
    const node = item(gltf.nodes, id)
    check(node.skin === undefined)
    const matrix = transform(node, parent)
    if (node.mesh !== undefined) {
      const mesh = item(gltf.meshes, node.mesh)
      for (const shape of list(mesh.primitives)) primitive(object(shape), matrix)
    }
    for (const child of list(node.children ?? [])) visit(child, matrix, depth + 1)
  }
  const scene = item(gltf.scenes, gltf.scene ?? 0)
  for (const index of list(scene.nodes)) visit(index, identity, 0)
  check(triangles.length)
  return triangles
}
