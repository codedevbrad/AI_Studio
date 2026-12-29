import { camera, cycle, defaultView, desks, focus, rowTravel, width } from '../src/renderer/src/features/studio/loft/layout'
import { validView } from '../src/shared/loft'
import { expect, it } from 'vitest'
import { bounds, panes, pose, sampleState } from '../src/renderer/src/features/studio/loft/motion'

it('keeps the rain masks apart at every row of the sloping skylight', () => {
  for (let y = 93; y <= 235; y++) {
    let previous = 0
    for (const pane of panes) {
      const [left,right] = bounds(pane,y)
      expect(left).toBeGreaterThan(previous)
      expect(right).toBeGreaterThan(left)
      previous = right
    }
  }
})

it('staggers gestures and gives each worker typing and mouse time', () => {
  const sequences = [0,1,2].map((seat) =>
    Array.from({ length: 150 }, (_, i) => pose(seat,i/10).activity))
  for (const sequence of sequences)
    expect(new Set(sequence)).toEqual(new Set(['type','mouse']))
  expect(new Set(sequences.map((sequence) => sequence.join())).size).toBe(3)
})

it('holds character frames for a tenth of a second independent of weather rate', () => {
  expect(pose(1,1.51)).toEqual(pose(1,1.59))
})

it('separates idle gestures from work and covers the five preview states', () => {
  const states = new Set()
  for (let i=0;i<12;i++) for(let t=0;t<40;t++) {
    states.add(sampleState(i,t))
    expect(pose(i,t,'idle').activity).toBe('idle')
  }
  expect(states).toEqual(new Set(['idle','work','review','blocked','rest']))
})

it.each([0,4,8,12,16,24,36,48])('lays out %i seats without collisions and cycles every team', count => {
  const initial = {...defaultView,count}
  const seen = new Set<number>()
  let v = initial
  for(let row=0;row<Math.ceil(count/12);row++) {
    let right = 0
    for(const seat of desks(count,row)) {
      expect(seat.x-49).toBeGreaterThan(right)
      right = seat.x+49
      expect(right).toBeLessThan(width)
      seen.add(seat.id)
      const view = focus({...initial,row},seat.team,seat.id%12)
      expect(validView(view)).toBe(true)
      expect(Math.abs(seat.x/width-view.x)*view.zoom).toBeLessThan(.42)
    }
  }
  expect(seen.size).toBe(count)
  for(let i=0;i<Math.ceil(count/3);i++) {
    v=cycle(v,1)
    expect(v.row*4+v.team).toBe(i)
    expect(validView(v)).toBe(true)
  }
  expect(cycle(v,1)).toEqual(cycle(initial,1))
  expect(cycle(initial,-1)).toEqual(v)
})

it('clamps pan and zoom and rejects malformed layouts', () => {
  expect(camera(defaultView,7,-1,1)).toMatchObject({x:.125,y:.875,zoom:4})
  expect(camera(defaultView,.1,.7,.2)).toEqual(defaultView)
  for (const patch of [{count:49},{row:1},{team:4},{y:NaN},{desk:1},{extra:1},{zoom:Infinity}])
    expect(validView({...defaultView,...patch})).toBe(false)
})

it.each([16,24,36,48])('continues across every row and rewinds at the end of %i seats', count => {
  const first = focus({ ...defaultView, count }, 0)
  const total = Math.ceil(count / 3)
  let from = first
  for (let i = 1; i <= total; i++) {
    const to = cycle(from, 1)
    const pan = rowTravel(from, to)
    if (from.row === to.row) {
      expect(pan).toBeNull()
    } else {
      const direction = i === total ? -1 : 1
      expect(pan!.side).toBe(direction)
      expect(Math.sign(pan!.x + pan!.side)).toBe(direction)
      expect(pan!.scale).toBe(1)
      expect(pan!.y).toBe(0)
      const back = rowTravel(to, cycle(to, -1))!
      expect(back.side).toBe(-direction)
      expect(back.x).toBeCloseTo(-pan!.x)
    }
    from = to
  }
  expect(from).toEqual(first)
})

it('aligns both rows from a zoomed and panned view and skips layout resets', () => {
  const from = camera(focus({ ...defaultView, count: 24 }, 3), 2, .68, .6)
  const to = cycle(from, 1)
  const pan = rowTravel(from, to)!
  expect((to.x - pan.x) * to.zoom).toBeCloseTo(from.x * from.zoom)
  expect((to.y - pan.y) * to.zoom).toBeCloseTo(from.y * from.zoom)
  expect(pan.scale * to.zoom).toBeCloseTo(from.zoom)
  expect(rowTravel(from, focus(to, -1))).toBeNull()
  expect(rowTravel(from, { ...to, count: 36 })).toBeNull()
})
