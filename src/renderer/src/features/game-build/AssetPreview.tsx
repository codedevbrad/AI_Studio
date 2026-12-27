import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Minus, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { readStaticMesh, type StaticTriangle } from '../../../../shared/game-glb'
import type { GamePreview } from '../../../../shared/game-preview'

type Point = StaticTriangle['a']
interface Camera {
  yaw: number
  pitch: number
  zoom: number
}
const initial: Camera = { yaw: -0.5, pitch: 0.3, zoom: 1 }

function fit(mesh: StaticTriangle[]) {
  const low = [Infinity, Infinity, Infinity],
    high = [-Infinity, -Infinity, -Infinity]
  for (const { a, b, c } of mesh) {
    for (const p of [a, b, c]) {
      for (let i = 0; i < 3; i++) {
        low[i] = Math.min(low[i]!, p[i]!)
        high[i] = Math.max(high[i]!, p[i]!)
      }
    }
  }
  const center = low.map((v, i) => (v + high[i]!) / 2) as Point
  const diameter = Math.hypot(...low.map((v, i) => high[i]! - v))
  if (!diameter) throw new Error('Empty model')
  return { center, diameter }
}

// An orthographic inspection view. Draw on camera changes only, including
// on machines where Electron's hardware acceleration is unavailable.
function paint(
  canvas: HTMLCanvasElement,
  mesh: StaticTriangle[],
  { center, diameter }: ReturnType<typeof fit>,
  { yaw, pitch, zoom }: Camera,
) {
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas unavailable')
  const width = canvas.width,
    height = canvas.height
  const scale = (Math.min(width, height) * 0.91 * zoom) / diameter
  const cy = Math.cos(yaw),
    sy = Math.sin(yaw),
    cp = Math.cos(pitch),
    sp = Math.sin(pitch)
  const project = ([x, y, z]: Point): Point => {
    x -= center[0]
    y -= center[1]
    z -= center[2]
    const depth = z * cy - x * sy
    return [
      width / 2 + (x * cy + z * sy) * scale,
      height / 2 - (y * cp - depth * sp) * scale,
      (y * sp + depth * cp) * scale,
    ]
  }
  const faces = mesh.map((t) => {
    const a = project(t.a),
      b = project(t.b),
      c = project(t.c)
    return { a, b, c, colour: t.colour, z: a[2] + b[2] + c[2] }
  })
  faces.sort((u, v) => u.z - v.z)
  context.clearRect(0, 0, width, height)
  // Many coincident triangles can otherwise repaint the entire buffer
  // thousands of times even when the file and vertex counts are small.
  let budget = 64 * width * height
  for (const { a, b, c, colour } of faces) {
    if (
      Math.max(a[0], b[0], c[0]) < 0 ||
      Math.min(a[0], b[0], c[0]) > width ||
      Math.max(a[1], b[1], c[1]) < 0 ||
      Math.min(a[1], b[1], c[1]) > height
    )
      continue
    const x = b[0] - a[0],
      y = b[1] - a[1],
      z = b[2] - a[2]
    const u = c[0] - a[0],
      v = c[1] - a[1],
      w = c[2] - a[2]
    const nx = y * w - z * v,
      ny = z * u - x * w,
      nz = x * v - y * u
    if (Math.abs(nz) < 0.001) continue
    budget -= Math.min(width * height, Math.abs(nz) / 2)
    if (budget < 0) throw new Error('Preview exceeds the draw budget')
    const light = Math.abs(-0.35 * nx - 0.7 * ny + 0.6 * nz) / Math.hypot(nx, ny, nz)
    context.fillStyle =
      'rgb(' + colour.map((value) => Math.round(value * (0.4 + 0.6 * light))).join(',') + ')'
    context.beginPath()
    context.moveTo(a[0], a[1])
    context.lineTo(b[0], b[1])
    context.lineTo(c[0], c[1])
    context.closePath()
    context.fill()
  }
}

function Model({ data }: { data: Uint8Array }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const camera = useRef(initial)
  const drag = useRef<{ x: number; y: number; id: number } | null>(null)
  const update = useRef<() => void>(() => {})
  const [failed, setFailed] = useState<Uint8Array | null>(null)
  useEffect(() => {
    camera.current = initial
    drag.current = null
    const target = canvas.current!
    let frame = 0
    try {
      const mesh = readStaticMesh(data)
      const bounds = fit(mesh)
      update.current = () => {
        if (frame) return
        // Coalesce pointer events even when a hidden Electron window pauses animation frames.
        frame = window.setTimeout(() => {
          frame = 0
          try {
            paint(target, mesh, bounds, camera.current)
          } catch {
            setFailed(data)
          }
        }, 16)
      }
      update.current()
    } catch {
      setFailed(data)
    }
    return () => {
      window.clearTimeout(frame)
      update.current = () => {}
    }
  }, [data])

  function change(yaw = 0, pitch = 0, zoom = 1) {
    const prev = camera.current
    camera.current = {
      yaw: prev.yaw + yaw,
      pitch: Math.max(-Math.PI / 2, Math.min(Math.PI / 2, prev.pitch + pitch)),
      zoom: Math.max(0.15, Math.min(8, prev.zoom * zoom)),
    }
    update.current()
  }
  const controls = [
    ['Rotate left', ArrowLeft, () => change(-0.3)],
    ['Rotate right', ArrowRight, () => change(0.3)],
    ['Tilt up', ArrowUp, () => change(0, 0.25)],
    ['Tilt down', ArrowDown, () => change(0, -0.25)],
    ['Zoom out', Minus, () => change(0, 0, 0.8)],
    ['Zoom in', Plus, () => change(0, 0, 1.25)],
  ] as const
  if (failed === data) return <p role="alert">Unable to display the model geometry.</p>
  return (
    <figure className="space-y-2">
      <canvas
        ref={canvas}
        width={840}
        height={540}
        className="block h-auto w-full touch-none cursor-grab rounded-lg bg-muted active:cursor-grabbing"
        aria-label="Static GLB model. Drag to rotate or use the camera buttons."
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button !== 0) return
          event.currentTarget.setPointerCapture(event.pointerId)
          drag.current = { x: event.clientX, y: event.clientY, id: event.pointerId }
        }}
        onPointerMove={(event) => {
          const start = drag.current
          if (start?.id !== event.pointerId) return
          change((event.clientX - start.x) / 80, (event.clientY - start.y) / 80)
          drag.current = { x: event.clientX, y: event.clientY, id: event.pointerId }
        }}
        onLostPointerCapture={() => {
          drag.current = null
        }}
      />
      <div className="flex flex-wrap gap-1.5">
        {controls.map(([name, Icon, action]) => (
          <Button
            type="button"
            size="sm"
            variant="outline"
            key={name}
            aria-label={name}
            title={name}
            onClick={action}
          >
            <Icon aria-hidden="true" />
          </Button>
        ))}
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => {
            camera.current = initial
            update.current()
          }}
        >
          Fit model
        </Button>
      </div>
      <figcaption className="text-muted-foreground text-xs">
        Drag to rotate. Static geometry and base colours only. Textures and animation stay in the
        source.
      </figcaption>
    </figure>
  )
}

function Media({ preview }: { preview: Exclude<GamePreview, { kind: 'glb' }> }) {
  const image = useRef<HTMLImageElement>(null)
  const audio = useRef<HTMLAudioElement>(null)
  const [failed, setFailed] = useState<Uint8Array | null>(null)
  const { data, mime, kind } = preview
  useEffect(() => {
    const blob = new Blob([new Uint8Array(data)], { type: mime })
    if (kind === 'audio') {
      const player = audio.current!
      const url = URL.createObjectURL(blob)
      player.src = url
      return () => {
        player.pause()
        player.removeAttribute('src')
        player.load()
        URL.revokeObjectURL(url)
      }
    }
    const target = image.current!
    const reader = new FileReader()
    reader.onload = () => {
      target.src = String(reader.result)
    }
    reader.onerror = () => setFailed(data)
    reader.readAsDataURL(blob)
    return () => {
      reader.abort()
      target.removeAttribute('src')
    }
  }, [data, kind, mime])
  const error = () => setFailed(data)
  return (
    <div>
      {kind === 'audio' ? (
        <audio
          ref={audio}
          aria-label="Audio preview"
          controls
          preload="metadata"
          className="w-full"
          onError={error}
        />
      ) : (
        <img
          ref={image}
          alt="Game asset preview"
          className="mx-auto max-h-96 max-w-full object-contain"
          onError={error}
        />
      )}
      {failed === data && <p role="alert">This media file could not be decoded.</p>}
    </div>
  )
}

export function AssetPreview({ preview }: { preview: GamePreview }) {
  return preview.kind === 'glb' ? <Model data={preview.data} /> : <Media preview={preview} />
}
