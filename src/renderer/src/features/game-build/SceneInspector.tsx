import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Image as ImageIcon, MapPin, PinOff } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { sameGameFile } from '../../../../shared/game-files'
import type { FileScene } from '../../../../shared/game-build'
import { lockedFeature } from './build-views'
import type { WorkspaceView } from './file-workspace'
import './scene-inspector.css'

type ImageRef = { id: string; path: string }
type Pin = FileScene['pins'][number]
const filename = (path: string) => path.split('/').at(-1)!

// Each project/path pair mounts a fresh reader. Only main can resolve a game
// path and validate the actual image format and size.
function SceneImage({ id, path, children }: ImageRef & {
  children?: (image: ReactNode, ratio: number) => ReactNode
}) {
  const image = useRef<HTMLImageElement>(null)
  const [error, setError] = useState('')
  const [ratio, setRatio] = useState(0)
  const [attempt, retry] = useState(0)
  useEffect(() => {
    let current = true
    const reader = new FileReader()
    const target = image.current!
    const failed = () => {
      if (current) setError('Unable to load this reference. Check the file and try again.')
    }
    reader.onload = () => {
      if (current) target.src = String(reader.result)
    }
    reader.onerror = failed
    void window.studio.gameFiles(id, { type: 'preview', path }).then((reply) => {
      if (!current) return
      if (!reply.ok) return setError(reply.error)
      if (reply.type !== 'preview' || reply.preview.kind !== 'image') return failed()
      const { data, mime } = reply.preview
      reader.readAsDataURL(new Blob([new Uint8Array(data)], { type: mime }))
    }).catch(failed)
    return () => {
      current = false
      reader.abort()
      target.removeAttribute('src')
    }
  }, [id, path, attempt])
  const img = (
    <img
      ref={image}
      alt={'Scene reference · ' + filename(path)}
      data-scene-image={ratio > 0 ? '' : undefined}
      draggable={false}
      onLoad={({ currentTarget }) => setRatio(currentTarget.naturalWidth / currentTarget.naturalHeight)}
      onError={() => setError('This reference could not be decoded.')}
    />
  )
  if (error) return (
    <div className="gf-scene-message" role="alert">
      {error}
      <Button size="sm" variant="outline" onClick={() => {
        setRatio(0)
        setError('')
        retry(n => n + 1)
      }}>Retry</Button>
    </div>
  )
  return (
    <>
      {!ratio && <small role="status">Loading scene…</small>}
      {children ? children(img, ratio) : img}
    </>
  )
}

export function SceneThumbnail({ id, path }: ImageRef) {
  return (
    <div className="gf-scene-thumbnail">
      <SceneImage key={id + ':' + path} id={id} path={path} />
    </div>
  )
}

type EditorProps = {
  scene: FileScene
  selected: string
  editable: boolean
  available: boolean
  select: WorkspaceView['select']
  commit: (scene: FileScene | null) => Promise<boolean>
  image: ReactNode
  ratio: number
}

function SceneBoard({ scene, selected, editable, available, select, commit, image, ratio }: EditorProps) {
  const [position, setPosition] = useState<Pin>()
  const index = scene.pins.findIndex(pin => sameGameFile(pin.path, selected))
  const pin = scene.pins[index]
  const draft = editable && position?.path === selected ? position : undefined
  const canPlace = available && selected && !sameGameFile(scene.image, selected)
  const atLimit = !pin && scene.pins.length >= 100
  async function apply(point?: Pin) {
    const pins = [...scene.pins]
    if (point) pins[index < 0 ? pins.length : index] = point
    else pins.splice(index, 1)
    if (await commit({ ...scene, pins })) setPosition(undefined)
  }
  return (
    <>
      <div className="gf-scene-frame">
        <div className="gf-scene-picture" style={{ maxWidth: ratio ? ratio * 420 : '100%' }}>
          {image}
          {ratio > 0 && scene.pins.map((marker, i) => (
            <button
              key={marker.path}
              className="gf-scene-pin"
              data-scene-pin={i + 1}
              style={{ left: marker.x + '%', top: marker.y + '%' }}
              aria-label={'Marker ' + (i + 1) + ' · ' + marker.path}
              aria-pressed={i === index}
              title={marker.path}
              disabled={!!draft}
              onClick={() => select(marker.path)}
            >
              {i + 1}
            </button>
          ))}
          {draft && (
            <>
              <button
                className="gf-scene-target"
                aria-label="Click to position the marker or press Enter to centre it"
                onClick={event => {
                  const rect = event.currentTarget.getBoundingClientRect()
                  const percent = (value: number) => Math.max(0, Math.min(100, Math.round(value * 1000) / 10))
                  setPosition({
                    path: selected,
                    x: event.detail ? percent((event.clientX - rect.left) / rect.width) : 50,
                    y: event.detail ? percent((event.clientY - rect.top) / rect.height) : 50,
                  })
                }}
              />
              <span className="gf-scene-pin gf-scene-draft"
                style={{ left: (draft.x || 0) + '%', top: (draft.y || 0) + '%' }}>
                {pin ? index + 1 : scene.pins.length + 1}
              </span>
            </>
          )}
        </div>
      </div>
      {ratio > 0 && draft ? (
        <form className="gf-scene-editor" onSubmit={event => {
          event.preventDefault()
          void apply(draft)
        }}>
          <small>Click the image or enter the position of {filename(selected)} as a percentage from the left and top.</small>
          {(['x', 'y'] as const).map(axis => (
            <label key={axis}>
              {axis === 'x' ? 'Left %' : 'Top %'}
              <input
                id={'scene-' + axis}
                type="number"
                min={0}
                max={100}
                step="any"
                required
                className="gb-select"
                value={Number.isFinite(draft[axis]) ? draft[axis] : ''}
                onChange={event => setPosition({ ...draft, [axis]: event.currentTarget.valueAsNumber })}
              />
            </label>
          ))}
          <Button size="sm" type="submit" data-save-pin>Save marker</Button>
          <Button size="sm" type="button" variant="outline" onClick={() => setPosition(undefined)}>Cancel</Button>
        </form>
      ) : ratio > 0 && editable && (
        <div className="gf-scene-controls">
          {!canPlace ? <small>Select another linked file to place a marker.</small> :
            atLimit ? <small>All 100 markers are in use. Remove a marker before adding another.</small> :
              <Button size="sm" data-place-pin onClick={() => setPosition({ path: selected, x: pin?.x ?? 50, y: pin?.y ?? 50 })}>
                <MapPin />{pin ? 'Move marker' : 'Place marker'}
              </Button>}
          {pin && <Button size="sm" variant="outline" data-remove-pin onClick={() => void apply()}>
            <PinOff /> Remove marker
          </Button>}
        </div>
      )}
    </>
  )
}

export function SceneInspector(props: WorkspaceView) {
  const scene = props.build.scenes?.find(item => item.featureId === props.folder.feature?.id)
  return <ScenePanel key={props.folder.id + ':' + (scene?.image ?? '')} {...props} scene={scene} />
}

function ScenePanel({ build, folder, entry, select, save, scene }: WorkspaceView & {
  scene: FileScene | undefined
}) {
  const [chosen, choose] = useState(scene?.image ?? '')
  const [busy, setBusy] = useState(false)
  const [limit, setLimit] = useState(60)
  const feature = folder.feature
  const locked = !feature || lockedFeature(build, feature)
  const images = folder.entries.filter(item => item.file && /\.jpe?g$|\.png$/i.test(item.path))
  const image = images.find(item => sameGameFile(item.path, chosen))
  const current = scene && sameGameFile(scene.image, chosen)
  const pins = scene?.pins ?? []
  const ordered = new Map(folder.entries.map(item => [item.path.toLowerCase(), item]))
  const markers = pins.map(pin => ordered.get(pin.path.toLowerCase())).filter(item => !!item)
  for (const pin of pins) ordered.delete(pin.path.toLowerCase())
  const unpinned = [...ordered.values()]
  async function commit(value: FileScene | null) {
    if (!feature || locked || busy) return false
    setBusy(true)
    try {
      return await save({ type: 'scene', featureId: feature.id, value })
    } finally {
      setBusy(false)
    }
  }
  function replace(value: FileScene | null) {
    if (pins.length && !window.confirm('Remove all scene markers? The linked files will stay in place.')) return
    void commit(value)
  }
  function files(list: typeof folder.entries, numbered: boolean) {
    return list.map((item, index) => (
      <button key={item.path} title={item.path} data-scene-file={item.path}
        aria-pressed={!!entry && sameGameFile(item.path, entry.path)} onClick={() => select(item.path)}>
        {numbered && <b>{index + 1}</b>}
        {filename(item.path)}{!item.file && ' · Missing'}
      </button>
    ))
  }
  return (
    <section className="gf-scene" data-scene-inspector aria-label="Scene reference">
      {!feature ? <p className="gf-scene-message">Choose a feature or reusable pack to inspect its scene.</p> : (
        <>
          <div className="gf-scene-controls">
            <ImageIcon size={16} aria-hidden="true" />
            <select className="gb-select" id="scene-reference" aria-label="Scene reference"
              value={image?.path ?? chosen} disabled={locked || busy || !images.length}
              onChange={event => choose(event.currentTarget.value)}>
              <option value="" disabled>Choose a reference image</option>
              {chosen && !image && <option value={chosen} disabled>{filename(chosen)} · Unavailable</option>}
              {images.map(item => <option value={item.path} key={item.path}>{item.path}</option>)}
            </select>
            {scene && !locked && (
              <Button size="sm" variant="outline" disabled={busy} data-clear-scene
                onClick={() => current ? replace(null) : choose(scene.image)}>
                {current ? 'Clear scene' : 'Cancel'}
              </Button>
            )}
          </div>
          {locked && <small>Approved milestone · Reopen it in Game Build to edit this scene.</small>}
          {image ? (
            <SceneImage key={image.path} id={build.projectId} path={image.path}>
              {(img, ratio) => current ? (
                <SceneBoard scene={scene} selected={entry?.path ?? ''} editable={!locked && !busy} available={!!entry?.file}
                  select={select} commit={commit} image={img} ratio={ratio} />
              ) : (
                <div className="gf-scene-preview">
                  {img}
                  {ratio > 0 && !locked && <Button size="sm" data-use-scene disabled={busy}
                    onClick={() => replace({ featureId: feature.id, image: image.path, pins: [] })}>
                    Use this image
                  </Button>}
                </div>
              )}
            </SceneImage>
          ) : (
            <p className="gf-scene-message">
              {chosen ? 'Reference unavailable. Check the file and refresh.' :
                images.length ? 'Choose a linked image to preview it here.' :
                  'Link a PNG or JPEG screenshot or render to this feature in Game Files.'}
            </p>
          )}
        </>
      )}
      {busy && <small role="status">Saving scene…</small>}
      {markers.length > 0 && <div className="gf-scene-files" aria-label="Scene markers">{files(markers, true)}</div>}
      {unpinned.length > 0 && (
        <>
          <small>{markers.length ? 'Other linked files' : 'Files'} · {unpinned.length}</small>
          <div className="gf-scene-files">
            {files(unpinned.slice(0, limit), false)}
            {limit < unpinned.length && <button onClick={() => setLimit(limit + 60)}>Show more</button>}
          </div>
        </>
      )}
    </section>
  )
}
