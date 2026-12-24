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

export type Activity = 'idle' | 'work' | 'review' | 'blocked' | 'rest'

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
  if (state !== 'work') {
    const [lean, rise, reach] = {
      review: [-6,-5,-5], idle:[-2,0,-7], blocked:[-4,4,-17], rest:[-9,-4,-13],
    }[state] as [number,number,number]
    return {activity:state, lean:lean+Math.round(breath),rise:rise+Math.round(breath),
      wrist: state === 'blocked' ? -26 : state === 'rest' ? 10 : 0, reach}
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
