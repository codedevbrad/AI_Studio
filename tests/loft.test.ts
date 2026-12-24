import { expect, it } from 'vitest'
import { bounds, panes, pose } from '../src/renderer/src/features/studio/loft/motion'

it('keeps the rain masks apart at every row of the sloping skylight', () => {
  for (let y = 11; y <= 69; y++) {
    let previous = 0
    for (const pane of panes) {
      const [left,right] = bounds(pane,y)
      expect(left).toBeGreaterThan(previous)
      expect(right).toBeGreaterThan(left)
      previous = right
    }
  }
})

it('staggers gestures and gives each worker typing, mouse and review time', () => {
  const sequences = [0,1,2].map((seat) =>
    Array.from({ length: 150 }, (_, i) => pose(seat,i/10).activity))
  for (const sequence of sequences)
    expect(new Set(sequence)).toEqual(new Set(['type','review','mouse']))
  expect(new Set(sequences.map((sequence) => sequence.join())).size).toBe(3)
})

it('holds character frames for a tenth of a second independent of weather rate', () => {
  expect(pose(1,1.51)).toEqual(pose(1,1.59))
})
