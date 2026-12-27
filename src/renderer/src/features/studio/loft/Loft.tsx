import { useLocation, useNavigate, useParams } from 'react-router'
import { ActivityIndicator } from '../../activity/ActivityIndicator'
import { useEmployeeActivity } from '../../activity/useEmployeeActivity'
import { deskActivity } from './motion'
import { FollowPicker } from './FollowPicker'
import { ProfileDrawer } from '../../team/ProfileDrawer'
import { useTeam } from '../../team/useTeam'
import { useEmployeeQueues } from '../../team/useEmployeeQueues'
import { queueSize } from '../../team/task-queues'
import { SeatingDialog } from './SeatingDialog'
import { groupLabels, occupiedDesks } from './occupancy'
import { requiredDesks, rowSize } from '../../../../../shared/seating'
import { useMemo, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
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
  const [ready, setReady] = useState(!id)
  const dirty = useRef(false)
  useEffect(() => {
    if (!id) return
    let disposed = false
    void window.studio.loft(id,null).then(data => {
      if (!disposed && !dirty.current) {
        if (data) set(data)
        else fail(true)
      }
    }).catch(() => {
      if (!disposed) fail(true)
    }).finally(() => {
      if (!disposed) setReady(true)
    })
    return () => { disposed = true }
  }, [id])
  function update(next: LoftView, save = true) {
    dirty.current = true
    set(next)
    if (id && save) {
      void window.studio.loft(id,next).then(data => fail(!data)).catch(() => fail(true))
    }
  }
  return {view, update, error, ready}
}

export function Loft({ artwork, project }: { artwork: () => void; project: string | undefined }) {
  const host = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDialogElement>(null)
  const drag = useRef<Drag | null>(null)
  const reduced = usePreferences(s => s.motion)
  const [paused, setPaused] = useState(() => reduced || matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [full, setFull] = useState(false)
  const [stage, setStage] = useState<Stage>()
  const [failed, setFailed] = useState(false)
  const [demo,setDemo] = useState(!project)
  const {view,update:saveView,error,ready} = useView(project)
  const [following, follow] = useState('')
  // Follow is temporary. An explicit camera move takes back control.
  function update(next: LoftView, save = true) {
    follow('')
    saveView(next, save)
  }
  const location = useLocation()
  const navigate = useNavigate()
  const { projectId } = useParams()
  const [profile, setProfile] = useState<{ employeeId: string; queue: boolean }>()
  const queues = useEmployeeQueues(project)
  const pendingFocus = useRef<number | null>(null)
  const seatingButton = useRef<HTMLButtonElement>(null)
  const { team, run, refresh, busy, error: rosterError } = useTeam(project)
  const [seating, setSeating] = useState<{ employeeId?: string } | null>(null)
  const activity = useEmployeeActivity(project, team)
  const occupants = useMemo(() => project ? occupiedDesks(team, activity) : undefined, [team,project,activity])
  const tracked = team?.members.find(m => m.employeeId === following)
  const trackedName = tracked && team?.employees.find(p => p.id === following && !p.archived)?.name
  const trackedState = tracked && activity.get(following)
  useEffect(() => {
    if (team && following && !trackedName) follow('')
  }, [team, following, trackedName])
  const minimum = team ? requiredDesks(team) : rowSize
  const base = project && view.count < minimum ? {...view, count:minimum} : view
  const target = tracked?.desk
  const v = target === undefined ? base : target === null ? focus(base, -1)
    : focus({...base, row:Math.floor(target/rowSize)}, Math.floor(target%rowSize/3), target%rowSize)
  const seats = desks(v.count,v.row)
  const available = occupants ? groupLabels(occupants,v.row) : teams.slice(0,Math.ceil(seats.length/3))
  const selectedId = v.row * rowSize + v.desk
  const selected = v.desk < 0 ? undefined : occupants?.get(selectedId)
  const focusedState = trackedState ?? selected?.state
  const detail = v.desk < 0 ? '' : ' · Desk ' + (selectedId+1) +
    (occupants ? ' · ' + (selected?.employee.name ?? 'Vacant') : '')
  const waiting = (team?.members.length ?? 0) - (occupants?.size ?? 0)
  const overview = occupants ? occupants.size + ' seated' + (waiting ? ' · ' + waiting + ' unseated' : '') : 'All teams'
  const title = trackedName && target === null ? trackedName + ' · Unseated' :
    !v.count ? 'Empty studio' : v.team < 0 ? overview : (selected && v.desk >= 0 ? selected.department : available[v.team]) + detail
  function focusDesk(desk: number) {
    const local = desk % rowSize
    update(focus({...v, row: Math.floor(desk / rowSize)}, Math.floor(local / 3), local))
    pendingFocus.current = desk
    setSeating(null)
    setProfile(undefined)
  }

  // The route is keyed by game. Read the saved view and this game's roster
  // before applying a one-time request from Team or returning from a task.
  const locate = useEffectEvent((employeeId: string, queue = false) => {
    const member = team?.members.find(m => m.employeeId === employeeId)
    if (!member || !team?.employees.some(e => e.id === employeeId && !e.archived)) return
    if (member.desk === null) {
      if (queue) {
        setProfile({ employeeId, queue })
        return
      }
      setProfile(undefined)
      seatingButton.current?.focus({ preventScroll: true })
      setSeating({ employeeId })
    } else if (occupants?.get(member.desk)?.employee.id === employeeId) {
      focusDesk(member.desk)
      if (queue) setProfile({ employeeId, queue })
    }
  })
  useEffect(() => {
    if (!project || projectId !== project || !ready || !team) return
    const queue = location.state?.queueEmployee
    const employeeId = queue ?? location.state?.locate
    const requested = location.state?.followEmployee
    if (typeof requested === 'string') {
      // Following from Operations is a camera request, including for a
      // member without a desk. Only explicit seating actions open a dialog.
      const member = team.members.some((m) => m.employeeId === requested)
      const active = team.employees.some((e) => e.id === requested && !e.archived)
      follow(member && active ? requested : '')
    } else if (typeof employeeId === 'string') {
      locate(employeeId, typeof queue === 'string')
    } else return
    void navigate(location.pathname, { replace: true, state: null })
  }, [project, projectId, ready, team, location, navigate])

  // A floor change replaces the desk buttons, so focus the new DOM node
  // after the drawer or seating dialog has closed.
  useEffect(() => {
    const id = pendingFocus.current
    if (id === null || profile || seating || v.desk < 0 || id !== selectedId) return
    const button = frame.current?.querySelector<HTMLButtonElement>('[data-seat="' + id + '"]')
    if (!button) return
    pendingFocus.current = null
    button.focus({ preventScroll: true })
  })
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
    stage?.arrange(v.count,v.row,demo,occupants)
  },[stage,v.count,v.row,demo,occupants])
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
    if (seating || profile || e.target instanceof HTMLSelectElement || e.ctrlKey || e.metaKey || e.altKey) return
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
      {profile && team && (
        <ProfileDrawer
          activity={activity.get(profile.employeeId)}
          team={team}
          employeeId={profile.employeeId}
          openQueue={profile.queue}
          queueFrom="studio"
          queues={queues}
          busy={busy}
          error={rosterError}
          run={run}
          close={() => {
            pendingFocus.current = selectedId
            setProfile(undefined)
          }}
          locate={() => {
            const desk = team.members.find((m) => m.employeeId === profile.employeeId)?.desk
            if (desk != null) focusDesk(desk)
            else {
              setProfile(undefined)
              setSeating({ employeeId: profile.employeeId })
            }
          }}
        />
      )}
      {seating && team && <SeatingDialog team={team} busy={busy} error={rosterError} run={run}
        employeeId={seating.employeeId} close={() => setSeating(null)} focusDesk={focusDesk} refresh={refresh}/>}
      <div className="loft-scene">
        <div ref={frame} className="loft-frame" data-motion={!paused} tabIndex={0} role="group"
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
            const occupant = occupants?.get(id)
            const count = queueSize(occupant && queues.board?.byEmployee.get(occupant.employee.id))
            const state = occupant?.state
            const execution = state?.origin === 'simulation' || state?.origin === 'live'
            const preview = demo && !execution
            const label = preview ? 'Simulated preview' : state?.label
            const reporting = !preview && (state?.origin === 'report' || execution)
            const name = (occupant?.department ?? available[team]) + ' · Desk ' + (id+1) +
              (occupants ? ' · ' + (occupant?.employee.name ?? 'Vacant') : '') +
              (label ? ' · ' + label : '') + (count ? ' · Queue ' + count : '')
            return <button key={id} className="loft-seat" data-seat={id} data-occupant={occupant?.employee.id} title={name}
              data-queue-count={occupant && queues.board ? count : undefined}
              data-worker-status={occupant ? occupant.status ?? 'unknown' : undefined}
              data-origin={preview ? 'demo' : state?.origin} data-mode={preview ? undefined : state?.mode ?? undefined}
              data-event-id={preview ? undefined : state?.eventId}
              data-run-id={state?.runId} data-run-state={state?.runState}
              data-worker-pose={occupant ? preview ? 'preview' : deskActivity(id,0,false,occupant.status,state) : undefined}
              aria-label={name} aria-pressed={v.desk === index}
              style={{left:cx*100+'%', top:cy*100+'%', width:5.9*v.zoom+'%',height:18*v.zoom+'%'}}
              aria-haspopup={occupant ? 'dialog' : undefined}
              onClick={() => {
                if (id !== target) update(focus(v,team,index))
                if (occupant) setProfile({ employeeId: occupant.employee.id, queue: false })
              }}>
              {count > 0 && <b className="loft-queue" aria-hidden="true">{count > 99 ? '99+' : count}</b>}
              {execution && <b className="loft-rehearsal" aria-hidden="true">{state.origin==='live'?'CODEX':'SIM'}</b>}
              <span>{occupant ? occupant.employee.name : occupants ? 'Vacant · '+(id+1) : v.zoom>2 ? 'Desk '+(id+1) : id+1}
                {reporting && <small>{label}</small>}
              </span>
            </button>
          })}
        </div>
        <div className="loft-status" aria-live="polite">
          {failed ? 'Animation unavailable' : error ? 'Layout unavailable' : rosterError ? 'Team unavailable' :
            !stage || (project && !team) ? 'Loading…' : (
              <>
                <span className="block truncate">{title}</span>
                {(selected || tracked) && (
                  <div className="loft-activity">
                    {demo && focusedState?.origin !== 'simulation' && focusedState?.origin !== 'live'
                      ? 'Simulated preview' : <ActivityIndicator state={focusedState} />}
                    {trackedName && target === null && (
                      <button onClick={() => setSeating({ employeeId: following })}>Assign a desk</button>
                    )}
                  </div>
                )}
              </>
            )}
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
          {available.map((name,i) => <button key={i} data-team={i} title={name}
            aria-pressed={v.team===i} onClick={() => update(focus(v,v.team===i ? -1 : i))}>
            <Users/><span>{name}</span>
          </button>)}
        </div>}
      </div>
      <div className="caption">
        <div className="loft-options">
          {team && team.members.length>0 && <FollowPicker team={team} states={activity} value={following} follow={follow} />}
          {project && <button ref={seatingButton} data-open-seating disabled={busy || (!team && !rosterError)}
            aria-label={team ? 'Manage seating' : 'Retry team'} onClick={() => team ? setSeating({}) : refresh()}>
            <Users/>{team ? 'Seating' : rosterError ? 'Retry' : 'Loading'}
          </button>}
          <button aria-label="Simulate worker activity" title={demo ? 'End the pose preview' : 'Preview gestures without changing employee status'} aria-pressed={demo} onClick={() => setDemo(!demo)}>
            {project ? (demo ? 'Simulated preview' : 'Preview poses') : (demo ? 'Demo · Preview' : 'Demo · Idle')}
          </button>
          <select aria-label={project ? 'Office capacity' : 'Preview seats'} value={v.count}
            onChange={e => update({...defaultView,count:Number(e.target.value)})}>
            {(project ? [12,24,36,48] : [0,4,8,12,16,24,36,48]).map(n => <option key={n} value={n} disabled={!!project && n < minimum}>{n} seats</option>)}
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
    <dialog ref={panel} className="office" aria-label="Expanded studio" onKeyDown={key} onCancel={e => {
      if (e.target === e.currentTarget) setFull(false)
    }}>
      {scene}
    </dialog>
  ) : (
    <section className="office panel" aria-label="Animated studio" onKeyDown={key}>{scene}</section>
  )
}
