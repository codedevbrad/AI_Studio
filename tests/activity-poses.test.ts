import { expect, it, onTestFinished, vi } from 'vitest'
import {
  reconcileEmployee,
  signalTTL,
  type EmployeeState,
  type ReportMode,
} from '../src/shared/activity-state'
import type { TeamSnapshot } from '../src/shared/team'
import { workforce } from '../src/shared/workforce'
import { occupiedDesks } from '../src/renderer/src/features/studio/loft/occupancy'
import {
  deskActivity,
  pose,
  reportedPose,
  sampleState,
} from '../src/renderer/src/features/studio/loft/motion'
import { reportBadge } from '../src/renderer/src/features/studio/loft/worker'
import { createLoft } from '../src/renderer/src/features/studio/loft/stage'

const modes: ReportMode[] = ['typing', 'modelling', 'testing', 'waiting', 'attention']

function person(mode: ReportMode): EmployeeState {
  return { origin: 'report', mode, label: mode, sessions: 1 }
}

function team(): TeamSnapshot {
  const employee = { ...workforce[0]!.profile, id: 'A', archived: false }
  return {
    revision: 1,
    history: [],
    leadId: null,
    departments: [],
    employees: [employee],
    members: [
      {
        id: 'm',
        employeeId: 'A',
        departmentId: null,
        managerId: null,
        role: employee.role,
        allocation: 100,
        otherAllocation: 0,
        status: null,
        desk: 0,
      },
    ],
  }
}

it('has distinct poses at rest, including the mirrored seats, and staggers tool movements', () => {
  expect(modes.map(reportedPose)).toEqual(['work', 'modelling', 'testing', 'waiting', 'attention'])
  for (let seat = 0; seat < 48; seat++) {
    const frames = modes.map((mode) => {
      const activity = deskActivity(seat, 0, false, null, person(mode))
      const frame = pose(seat, 0, activity)
      expect(pose(seat, 0.09, activity)).toEqual(frame)
      return [frame.lean, frame.rise, frame.reach, frame.wrist].join('/')
    })
    expect(new Set(frames).size).toBe(modes.length)
  }
  for (const mode of ['modelling', 'testing'] as const) {
    const paths = [0, 1, 2].map((seat) => {
      const steps = Array.from({ length: 30 }, (_, i) => pose(seat, i / 10, mode))
      expect(new Set(steps.map((step) => step.reach)).size).toBeGreaterThan(3)
      expect(new Set(steps.map((step) => step.wrist)).size).toBeGreaterThan(3)
      return steps.map((step) => step.wrist).join()
    })
    expect(new Set(paths).size).toBe(3)
  }
})

it('uses different fixed pixel shapes even without colour, within the worker canvas', () => {
  const shapes = modes.map((mode) => {
    const boxes: number[][] = []
    const c = {
      fillRect(x: number, y: number, w: number, h: number) {
        expect(x >= 51 && x + w < 149 && y >= 505 && y + h <= 530).toBe(true)
        boxes.push([x, y, w, h])
      },
    } as CanvasRenderingContext2D
    reportBadge(c, 100, mode)
    return JSON.stringify(boxes)
  })
  expect(new Set(shapes).size).toBe(5)
})

it('follows the same employee to a new floor, keeping unseated and archived staff off the stage', () => {
  const roster = team()
  const states = new Map([
    ['A', person('testing')],
    ['other', person('modelling')],
  ])
  const before = structuredClone(roster)
  expect(occupiedDesks(roster).get(0)).not.toHaveProperty('state')
  expect(occupiedDesks(roster, states).get(0)?.state?.mode).toBe('testing')
  expect(roster).toEqual(before)
  roster.members[0]!.desk = 47
  const moved = occupiedDesks(roster, states)
  expect([...moved.keys()]).toEqual([47])
  expect(moved.get(47)?.state?.mode).toBe('testing')
  roster.members[0]!.desk = null
  expect(occupiedDesks(roster, states).size).toBe(0)
  roster.members[0]!.desk = 0
  roster.employees[0]!.archived = true
  expect(occupiedDesks(roster, states).size).toBe(0)
})

it('respects the reconciled state, manual poses, expiry and the separate demo', () => {
  const at = new Date(0).toISOString()
  const signal = {
    eventId: 'one',
    employeeId: 'A',
    sequence: 1,
    source: 'tool',
    timestamp: at,
    receivedAt: at,
    type: 'work.started',
    mode: 'modelling',
  } as const
  const active = reconcileEmployee('A', null, true, [signal], 100)
  expect(deskActivity(0, 9, false, null, active)).toBe('modelling')
  expect(deskActivity(0, 9, true, null, active)).toBe(sampleState(0, 9))
  const manual = reconcileEmployee('A', 'offline', true, [signal], 100)
  expect(deskActivity(0, 9, false, 'offline', manual)).toBe('rest')
  for (const state of [
    reconcileEmployee('A', null, false, [signal], 100),
    reconcileEmployee('A', null, true, [signal], signalTTL),
    reconcileEmployee('B', null, true, [signal], 100),
  ])
    expect(deskActivity(0, 9, false, null, state)).toBe('idle')
})

// Exercise actual layer painting with a small Pixi adapter. Electron smoke
// tests cover real Canvas rendering and the destruction of texture sources.
const pixi = vi.hoisted(() => ({ created: 0, updated: [] as number[], renders: 0, starts: 0 }))
vi.mock('pixi.js/unsafe-eval', () => ({}))
vi.mock('pixi.js', () => ({
  Application: class {
    canvas = { dataset: {} }
    stage = { addChild() {} }
    ticker = { started: false, add() {} }
    async init() {}
    start() {
      pixi.starts++
    }
    stop() {}
    render() {
      pixi.renders++
    }
    destroy() {}
  },
  Sprite: class {},
  Texture: {
    from(canvas: HTMLCanvasElement) {
      pixi.created++
      return { source: { update: () => pixi.updated.push(canvas.height) } }
    },
  },
}))

it('updates only staff while paused and avoids repainting unchanged or off-floor activity', async () => {
  const context = {
    save() {},
    restore() {},
    translate() {},
    scale() {},
    fillRect() {},
    clearRect() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    closePath() {},
    rect() {},
    clip() {},
    fill() {},
    ellipse() {},
    createRadialGradient: () => ({ addColorStop() {} }),
  }
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) })
  onTestFinished(() => {
    vi.unstubAllGlobals()
  })
  const loft = await createLoft()
  onTestFinished(() => loft.destroy())
  loft.play(false)
  const roster = team()
  const seats = (mode: ReportMode) =>
    occupiedDesks(structuredClone(roster), new Map([['A', person(mode)]]))
  loft.arrange(24, 0, false, seats('typing'))
  const { created, renders } = pixi
  expect(created).toBeGreaterThan(0)
  pixi.updated.length = 0
  loft.arrange(24, 0, false, seats('typing'))
  expect(pixi.updated).toEqual([])
  loft.arrange(24, 0, false, seats('modelling'))
  expect(pixi.updated).toEqual([200])
  expect(pixi.renders).toBe(renders + 1)
  loft.arrange(24, 0, true, seats('modelling'))
  loft.arrange(24, 0, true, seats('testing'))
  loft.arrange(24, 0, false, seats('testing'))
  expect(pixi.updated).toEqual([200, 200, 200])
  // A manual waiting declaration has the same pose, but no reported badge.
  loft.arrange(24, 0, false, seats('waiting'))
  roster.members[0]!.status = 'waiting'
  loft.arrange(24, 0, false, occupiedDesks(roster))
  expect(pixi.updated).toEqual([200, 200, 200, 200, 200])
  roster.members[0]!.desk = 16
  loft.arrange(24, 0, false, seats('testing'))
  pixi.updated.length = 0
  loft.arrange(24, 0, false, seats('attention'))
  expect(pixi.updated).toEqual([])
  loft.arrange(24, 1, false, seats('attention'))
  expect(pixi.updated).toContain(200)
  // During a pose preview, rehearsals still refresh the real seat. Neither
  // the adapter nor the preview may restart animation in reduced motion.
  loft.arrange(24, 1, true, seats('attention'))
  pixi.updated.length = 0
  const rehearsal = (mode: ReportMode) => occupiedDesks(roster, new Map([
    ['A', { ...person(mode), origin: 'simulation' as const, runId: 'run', sessions: 0 }],
  ]))
  loft.arrange(24, 1, true, rehearsal('typing'))
  loft.arrange(24, 1, true, rehearsal('typing'))
  loft.arrange(24, 1, true, rehearsal('waiting'))
  loft.arrange(24, 1, true, rehearsal('attention'))
  loft.arrange(24, 1, true, seats('attention'))
  expect(pixi.updated).toEqual([200, 200, 200, 200])
  expect(pixi.created).toBe(created)
  expect(pixi.starts).toBe(0)
  expect(loft.canvas.dataset.playing).toBe('false')
})
