import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Heart, ImageOff, Minus, Pencil, Play, Plus, X } from 'lucide-react'
import type { Item } from '../../../../shared/inspiration'

export function mediaURL(id: string) {
  return 'inspiration://media/' + encodeURIComponent(id)
}

// Only keep a bounded, still frame near the viewport. Motion never starts
// in a card, and we detach the original source as soon as the frame is ready.
export function Poster({ item }: { item: Item }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const canvas = ref.current!
    let release: (() => void) | undefined
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) {
        release?.()
        release = undefined
        canvas.width = canvas.height = 1
        return
      }
      const url = mediaURL(item.id)
      const fail = () => {
        setFailed(true)
        observer.disconnect()
        release?.()
      }
      const paint = (source: HTMLVideoElement | HTMLImageElement, width: number, height: number) => {
        const context = canvas.getContext('2d')
        if (!width || !height || !context) return fail()
        const scale = Math.min(1, 640 / Math.max(width, height))
        canvas.width = Math.max(1, Math.round(width * scale))
        canvas.height = Math.max(1, Math.round(height * scale))
        canvas.style.aspectRatio = width + ' / ' + height
        try {
          context.drawImage(source, 0, 0, canvas.width, canvas.height)
        } catch {
          return fail()
        }
        release?.()
      }
      if (item.kind === 'Video') {
        const video = document.createElement('video')
        release = () => {
          video.onloadeddata = video.onerror = null
          video.removeAttribute('src')
          video.load()
        }
        video.muted = true
        video.preload = 'auto'
        video.onerror = fail
        video.onloadeddata = () => paint(video, video.videoWidth, video.videoHeight)
        video.src = url
      } else {
        const image = new Image()
        release = () => {
          image.onload = image.onerror = null
          image.removeAttribute('src')
        }
        image.decoding = 'async'
        image.onerror = fail
        image.onload = () => paint(image, image.naturalWidth, image.naturalHeight)
        image.src = url
      }
    }, { rootMargin: '300px' })
    observer.observe(canvas)
    return () => {
      observer.disconnect()
      release?.()
    }
  }, [item.id, item.kind])
  return failed
    ? <span className="ins-unavailable"><ImageOff aria-hidden="true" />Preview unavailable</span>
    : <canvas ref={ref} role="img" aria-label={item.title} />
}

interface Props {
  item: Item
  count: number
  index: number
  busy: boolean
  error: string
  close: () => void
  move: (by: number) => void
  favourite: () => void
  edit: (() => void) | undefined
}

function Media({ item }: { item: Item }) {
  const [zoom, setZoom] = useState(1)
  const [playing, setPlaying] = useState(false)
  const [error, setError] = useState(false)
  const motion = item.kind !== 'Image'
  const video = item.kind === 'Video'
  const src = mediaURL(item.id)
  if (error) return <p role="alert" className="ins-unavailable"><ImageOff />Cannot display this file. Check the library file and format.</p>
  return (
    <div className="ins-stage">
      {motion && !playing ? (
        <button type="button" className="ins-play" aria-label={video ? 'Play video' : 'Play GIF'}
          onClick={() => setPlaying(true)}>
          <Poster item={item} />
          <span><Play size={24} fill="currentColor" /></span>
        </button>
      ) : video ? (
        <video src={src} controls autoPlay playsInline onError={() => setError(true)} aria-label={item.title} />
      ) : (
        <>
          <div className="ins-zoom">
            <img src={src} alt={item.title} draggable={false}
              style={{ width: zoom * 100 + '%', height: zoom * 100 + '%' }} onError={() => setError(true)} />
          </div>
          <div className="ins-view-tools">
            <button type="button" aria-label="Zoom out" disabled={zoom <= 1} onClick={() => setZoom(zoom - .5)}><Minus /></button>
            <button type="button" aria-label="Fit image" title="Fit image" onClick={() => setZoom(1)}>{zoom * 100}%</button>
            <button type="button" aria-label="Zoom in" disabled={zoom >= 5} onClick={() => setZoom(zoom + .5)}><Plus /></button>
            {motion && <button type="button" onClick={() => { setPlaying(false); setZoom(1) }}>Stop GIF</button>}
          </div>
        </>
      )}
    </div>
  )
}

export function Viewer({ item, close, move, index, count, busy, error, favourite, edit }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  const groups = [
    ['Categories', item.categories.join(' · ')],
    ['Visual styles', item.styles.join(' · ')],
    ['Aesthetics', item.themes.join(' · ')],
    ['Tags', item.tags.join(' · ')],
    ['Collections', item.collections.join(' · ')],
    ['Notes', item.notes], ['Source', item.source], ['Prompt', item.prompt],
    ['File', item.path],
  ]
  return (
    <dialog ref={ref} className="ins-viewer" aria-label={'Reference · ' + item.title} data-ins-viewer={item.id}
      onCancel={e => { e.preventDefault(); close() }}
      onKeyDown={event => {
        if (event.target instanceof HTMLVideoElement || event.altKey || event.ctrlKey || event.metaKey) return
        if (count < 2 || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return
        event.preventDefault()
        move(event.key === 'ArrowLeft' ? -1 : 1)
      }}>
      <div className="ins-view-bar">
        <button type="button" aria-label="Previous reference" disabled={count < 2} onClick={() => move(-1)}><ChevronLeft /></button>
        <span>{index + 1} / {count}</span>
        <button type="button" aria-label="Next reference" disabled={count < 2} onClick={() => move(1)}><ChevronRight /></button>
        <strong aria-live="polite">{item.title}</strong>
        <button type="button" aria-label="Favourite reference" aria-pressed={item.favourite}
          disabled={busy} onClick={favourite}><Heart /></button>
        {edit && <button type="button" aria-label="Edit reference" disabled={busy} onClick={edit}><Pencil /></button>}
        <button type="button" aria-label="Close viewer" onClick={close}><X /></button>
      </div>
      <Media key={item.id} item={item} />
      <div className="ins-details" key={item.id} tabIndex={0}>
        <small>{item.kind} · {(item.bytes / 1048576).toFixed(2)} MB</small>
        <h2>{item.title}</h2>
        {error && <p role="alert">{error}</p>}
        <dl>
          {groups.map(([label, value]) => value && <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
      </div>
    </dialog>
  )
}
