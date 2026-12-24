import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { ChevronLeft, ChevronRight, Image, Maximize2, Minimize2, Minus, Pause, Play, Plus, Scan, Users } from 'lucide-react'
import { usePreferences } from '@/app/preferences'
import { camera, cycle, defaultView, desks, focus, teams, width, type LoftView } from './layout'
import attic from './attic.png'
import './loft.css'

type Stage = Awaited<ReturnType<typeof import('./stage').createLoft>>
type Drag = {x:number; y:number; start:LoftView; moved:boolean}

function useView(id?: string) {
  const [view, set] = useState(defaultView)
  const [error, fail] = useState(false)
  const dirty = useRef(false)
  useEffect(() => {
    if (!id) return
    let disposed = false
    void window.studio.loft(id,null).then(data => {
      if (!disposed && !dirty.current) {
        if (data) set(data)
        else fail(true)
      }
    }).catch(() => fail(true))
    return () => { disposed = true }
  }, [id])
  function update(next: LoftView, save = true) {
    dirty.current = true
    set(next)
    if (id && save) {
      void window.studio.loft(id,next).then(data => fail(!data)).catch(() => fail(true))
    }
  }
  return {view, update, error}
}

export function Loft({ artwork, project }: { artwork: () => void; project: string | undefined }) {
  const host = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDialogElement>(null)
  const drag = useRef<Drag | null>(null)
  const reduced = usePreferences(s => s.motion)
  const [paused, setPaused] = useState(() => reduced || matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [full, setFull] = useState(false)
  const [stage, setStage] = useState<Stage>()
  const [failed, setFailed] = useState(false)
  const [demo,setDemo] = useState(!project)
  const {view:v,update,error} = useView(project)
  const seats = desks(v.count,v.row)
  const available = teams.slice(0,Math.ceil(seats.length/3))
  const selected = v.desk < 0 ? '' : ' · Desk ' + (v.row*12+v.desk+1)
  const title = !v.count ? 'Empty studio' : v.team < 0 ? 'All teams' : teams[v.team] + selected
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
    void start().catch(() => { if (!disposed) setFailed(true) })
    return () => {
      disposed = true
      current?.destroy()
    }
  }, [])
  useLayoutEffect(() => {
    if (stage) host.current?.append(stage.canvas)
    if (full && !panel.current?.open) panel.current?.showModal()
  }, [stage,full])
  useLayoutEffect(() => {
    stage?.arrange(v.count,v.row,demo)
  },[stage,v.count,v.row,demo])
  useEffect(() => {
    const sync = () => stage?.play(!paused && !document.hidden)
    sync()
    document.addEventListener('visibilitychange',sync)
    return () => document.removeEventListener('visibilitychange',sync)
  }, [paused,stage])

  useEffect(() => {
    const query = matchMedia('(prefers-reduced-motion: reduce)')
    const sync = () => { if (query.matches) setPaused(true) }
    query.addEventListener('change',sync)
    return () => query.removeEventListener('change',sync)
  }, [])

  function zoom(factor: number) {
    update(camera(v,v.zoom*factor,v.x,v.y))
  }
  function key(e: KeyboardEvent) {
    if (e.target instanceof HTMLSelectElement || e.ctrlKey || e.metaKey || e.altKey) return
    const step = .12/v.zoom
    switch (e.key) {
      case 'ArrowLeft': case 'ArrowRight': {
        const direction = e.key === 'ArrowLeft' ? -1 : 1
        if (e.shiftKey) update(camera(v,v.zoom,v.x+step*direction,v.y))
        else update(cycle(v,direction))
        break
      }
      case 'ArrowDown': case 'ArrowUp':
        update(camera(v,v.zoom,v.x,v.y+(e.key === 'ArrowDown' ? step : -step)))
        break
      case '+': case '=': zoom(1.25); break
      case '-': zoom(.8); break
      case 'Home': case '0': update(focus(v,-1)); break
      default: return
    }
    e.preventDefault()
  }

  const scene = (
    <>
      <div className="loft-scene">
        <div className="loft-frame" data-motion={!paused} tabIndex={0} role="group"
          aria-label="Studio camera. Left and right cycle teams. Shift and arrows pan. Plus and minus zoom. Home resets."
          onPointerDown={e => {
            if (e.button !== 0) return
            drag.current = {x:e.clientX,y:e.clientY,start:v,moved:false}
          }}
          onPointerMove={e => {
            const d = drag.current
            if (!d || !e.buttons || d.start.zoom === 1) return
            const dx = d.x-e.clientX, dy = d.y-e.clientY
            if (!d.moved && Math.hypot(dx,dy)<5) return
            e.currentTarget.setPointerCapture(e.pointerId)
            d.moved = true
            update(camera(d.start,d.start.zoom,d.start.x+dx/e.currentTarget.clientWidth/d.start.zoom,
              d.start.y+dy/e.currentTarget.clientHeight/d.start.zoom),false)
          }}
          onPointerUp={() => { if (drag.current?.moved) update(v); drag.current = null }}
          onPointerCancel={() => { drag.current = null }}
          onPointerLeave={() => { if (!drag.current?.moved) drag.current = null }}
        >
          <div ref={host} className="loft-layers" data-zoom={v.zoom} style={{
            width:v.zoom*100+'%',height:v.zoom*100+'%',
            left:(.5-v.x*v.zoom)*100+'%',top:(.5-v.y*v.zoom)*100+'%',
          }}>
            <img draggable={false} src={attic} alt="Four groups of desks below rainy attic skylights" />
          </div>
          {seats.map(({x,id,team},index) => {
            const cx = .5+(x/width-v.x)*v.zoom
            const cy = .5+(.636-v.y)*v.zoom
            if (cx<0 || cx>1 || cy<0 || cy>1) return null
            const name = teams[team] + ' · Desk ' + (id+1)
            return <button key={id} className="loft-seat" data-seat={id}
              aria-label={name} aria-pressed={v.desk === index}
              style={{left:cx*100+'%', top:cy*100+'%', width:5.9*v.zoom+'%',height:18*v.zoom+'%'}}
              onClick={() => update(focus(v,team,index))}>
              <span>{v.zoom>2 ? 'Desk '+(id+1) : id+1}</span>
            </button>
          })}
        </div>
        <div className="loft-status" aria-live="polite">
          {failed ? 'Animation unavailable' : error ? 'Layout unavailable' : !stage ? 'Loading…' : title}
        </div>
        <div className="loft-tools">
          <button title="Zoom out (−)" aria-label="Zoom out" disabled={v.zoom<=1} onClick={() => zoom(.8)}><Minus/></button>
          <button title="Reset view (Home)" aria-label="Reset view" onClick={() => update(focus(v,-1))}><Scan/></button>
          <button title="Zoom in (+)" aria-label="Zoom in" disabled={v.zoom>=4} onClick={() => zoom(1.25)}><Plus/></button>
        </div>
        {v.count>3 && <>
          <button className="loft-prev" aria-label="Previous team" onClick={() => update(cycle(v,-1))}><ChevronLeft/></button>
          <button className="loft-next" aria-label="Next team" onClick={() => update(cycle(v,1))}><ChevronRight/></button>
        </>}
        {available.length>0 && <div className="loft-teams" role="group" aria-label="Teams">
          {available.map((name,i) => <button key={name} data-team={i}
            aria-pressed={v.team===i} onClick={() => update(focus(v,v.team===i ? -1 : i))}>
            <Users/>{name}
          </button>)}
        </div>}
      </div>
      <div className="caption">
        <div className="loft-options">
          <button aria-label="Simulate worker activity" title="Toggle simulated work" aria-pressed={demo} onClick={() => setDemo(!demo)}>
            {demo ? 'Simulated' : 'Idle'}
          </button>
          <select aria-label="Preview seats" value={v.count}
            onChange={e => update({...defaultView,count:Number(e.target.value)})}>
            {[0,4,8,12,16,24,36,48].map(n => <option key={n} value={n}>{n} seats</option>)}
          </select>
          {v.count>12 && <select aria-label="Floor and row" value={v.row}
            onChange={e => update({...defaultView,count:v.count,row:Number(e.target.value)})}>
            {Array.from({length:Math.ceil(v.count/12)},(_,i) =>
              <option key={i} value={i}>F{Math.floor(i/2)+1} · Row {i%2+1}</option>)}
          </select>}
        </div>
        <div className="loft-actions">
          <button aria-label="View original artwork" title="Original attic" onClick={artwork}><Image/></button>
          <button disabled={!stage} aria-label={paused ? 'Play animation' : 'Pause animation'} onClick={() => setPaused(!paused)}>
            {paused ? <Play /> : <Pause />}<b>{paused ? 'Play' : 'Pause'}</b>
          </button>
          <button title={full ? 'Restore studio' : 'Expand studio'} aria-label={full ? 'Restore studio' : 'Expand studio'}
            onClick={() => setFull(!full)}>{full ? <Minimize2 /> : <Maximize2 />}</button>
        </div>
      </div>
    </>
  )
  return full ? (
    <dialog ref={panel} className="office" aria-label="Expanded studio" onKeyDown={key} onCancel={() => setFull(false)}>
      {scene}
    </dialog>
  ) : (
    <section className="office panel" aria-label="Animated studio" onKeyDown={key}>{scene}</section>
  )
}
