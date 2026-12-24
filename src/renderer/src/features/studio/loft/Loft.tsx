import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Image, Maximize2, Minimize2, Pause, Play } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { usePreferences } from '@/app/preferences'
import desk from './desk.png'
import './loft.css'

type Stage = Awaited<ReturnType<typeof import('./stage').createLoft>>

export function Loft({ artwork }: { artwork: () => void }) {
  const host = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDialogElement>(null)
  const reduced = usePreferences((s) => s.motion)
  const [paused, setPaused] = useState(() => reduced || matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [full, setFull] = useState(false)
  const [stage, setStage] = useState<Stage>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let disposed = false
    let current: Stage | undefined
    async function start() {
      const { createLoft } = await import('./stage')
      if (disposed) return
      const next = await createLoft()
      if (disposed) return next.destroy()
      current = next
      setStage(next)
    }
    void start().catch((error) => {
      console.error('Loft startup failed', String(error))
      if (!disposed) setFailed(true)
    })
    return () => {
      disposed = true
      current?.destroy()
    }
  }, [])
  useLayoutEffect(() => {
    if (stage) host.current?.append(stage.canvas)
    if (full && !panel.current?.open) panel.current?.showModal()
  }, [stage,full])
  useEffect(() => {
    const sync = () => stage?.play(!paused && !document.hidden)
    sync()
    document.addEventListener('visibilitychange',sync)
    return () => document.removeEventListener('visibilitychange',sync)
  }, [paused,stage])
  const scene = (
    <>
      <div className="loft-scene">
        <div ref={host} className="loft-layers">
          <img src={desk} alt="Three workstations beneath the rainy skylight in a warm attic studio" />
        </div>
      </div>
      <div className="caption">
        <div>
          <span>DESK PROTOTYPE</span>
          <p>{failed ? 'Animation unavailable' : !stage ? 'Loading…' : 'Simulated activity'}</p>
        </div>
        <div className="flex gap-1.5">
          <Button size="sm" variant="outline" aria-label="View original artwork" title="View original artwork" onClick={artwork}><Image /></Button>
          <Button size="sm" variant="outline" disabled={!stage} aria-label={paused ? 'Play animation' : 'Pause animation'} onClick={() => setPaused(!paused)}>
            {paused ? <Play /> : <Pause />}<b>{paused ? 'Play' : 'Pause'}</b>
          </Button>
          <Button size="sm" variant="outline" title={full ? 'Restore desk' : 'Expand desk'} aria-label={full ? 'Restore desk' : 'Expand desk'}
            onClick={() => setFull(!full)}>
            {full ? <Minimize2 /> : <Maximize2 />}
          </Button>
        </div>
      </div>
    </>
  )
  return full ? (
    <dialog ref={panel} className="office" aria-label="Expanded desk" onCancel={() => setFull(false)}>
      {scene}
    </dialog>
  ) : (
    <section className="office panel" aria-label="Three-person desk prototype">{scene}</section>
  )
}
