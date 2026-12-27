import type { EmployeeState, ReportMode } from '../../../../../shared/activity-state'
import type { ManualStatus } from '../../../../../shared/team'

// Pane edges at y=93 and y=235 on the 1672 × 941 artwork.
export const panes = [
  [220,247,185,294], [260,343,309,389],
  [474,578,498,594], [591,708,606,712], [720,812,723,798],
  [900,1008,881,979], [1022,1132,991,1093], [1147,1243,1107,1200],
  [1378,1466,1312,1402], [1477,1508,1418,1512],
] as const

export function bounds(pane: typeof panes[number], y: number) {
  const t = (y - 93) / 142
  return [pane[0] + (pane[2] - pane[0]) * t, pane[1] + (pane[3] - pane[1]) * t] as const
}

// Lean, rise, reach and wrist offset. Each pose must read even on a
// single paused frame. The three tool gestures have their own wrist motion.
const postures = {
  idle:      [-2, 0, -7, 0],
  available: [ 1,-4,-10, 7],
  planning:  [ 4, 1,-13,-21],
  waiting:   [-8, 1, -6, 5],
  review:    [-6,-5, -5, 0],
  blocked:   [-4, 4,-17,-26],
  error:     [ 5, 5,-10,-10],
  rest:      [-9,-4,-13,10],
  attention: [ 1,-6, -1,-25],
} as const
export type Activity = keyof typeof postures | 'work' | 'modelling' | 'testing'

const manualPoses: Record<ManualStatus, Activity> = {
  available: 'available',
  planning: 'planning',
  working: 'work',
  waiting: 'waiting',
  reviewing: 'review',
  blocked: 'blocked',
  error: 'error',
  offline: 'rest',
}

export function manualPose(status: ManualStatus | null): Activity {
  return status ? manualPoses[status] : 'idle'
}

export function reportedPose(mode: ReportMode): Activity {
  return mode === 'typing' ? 'work' : mode
}

// Reconciliation owns expiry and precedence. A queue, skill or workstation
// never implies that a worker is running a particular tool.
export function deskActivity(
  id: number,
  time: number,
  preview: boolean,
  status: ManualStatus | null,
  state?: EmployeeState,
): Activity {
  if (state?.origin === 'simulation'||state?.origin==='live') return state.mode ? reportedPose(state.mode) : 'idle'
  if (preview) return sampleState(id, time)
  if (state?.origin === 'report') return state.mode ? reportedPose(state.mode) : 'idle'
  if (state?.origin === 'idle' || state?.origin === 'unavailable') return 'idle'
  return manualPose(status)
}

export function sampleState(id: number, seconds: number): Activity {
  const step = (seconds * (.88 + id % 4 * .09) + id * 4.7) % 32
  if (step < 18) return 'work'
  if (step < 23) return 'review'
  if (step < 27) return 'idle'
  return id % 2 ? 'rest' : 'blocked'
}

export function pose(seat: number, time: number, state: Activity = 'work') {
  const speed = [1.1, 1.34, .92][seat % 3]!
  const tick = Math.floor(time * 10) / 10
  const t = tick * speed + seat * 3.7
  const breath = Math.sin(t*2)
  if (state === 'modelling') {
    // A small elliptical stylus stroke across the pen display.
    const sweep = Math.sin(t * 3)
    return {
      activity: state,
      lean: 5 + Math.round(sweep * 2),
      rise: 3 + Math.round(breath),
      wrist: -5 + Math.round(Math.cos(t * 3) * 3),
      reach: 4 + Math.round(sweep * 7),
    }
  }
  if (state === 'testing') {
    // Hold the controller above the desk, leaning into changes of direction.
    return {
      activity: state,
      lean: -3 + Math.round(Math.sin(t * 3) * 2),
      rise: -2 + Math.round(breath),
      wrist: -10 + Math.round(Math.sin(t * 6) * 2),
      reach: -6 + Math.round(Math.sin(t * 3) * 2),
    }
  }
  if (state !== 'work') {
    const [lean, rise, reach, wrist] = postures[state]
    return {activity:state, lean:lean+Math.round(breath), rise:rise+Math.round(breath), wrist, reach}
  }
  const mouse = t % 6 >= 4.5
  const key = Math.floor(t*8)%4
  return {
    activity: mouse ? 'mouse' : 'type',
    lean: Math.round(1.5*breath),
    rise: Math.round(Math.sin(t*2.5) + (key === 2 ? 1 : 0)),
    wrist: mouse ? 0 : [0,-3,1,-1][key]!,
    reach: mouse ? Math.round(12+3*Math.sin(t*7)) : key*2,
  }
}
