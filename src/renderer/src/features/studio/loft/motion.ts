// Coordinates are in the 640 × 360 pixel stage. Each window excludes its timber frame.
export const panes = [
  [82,145,102,164], [152,208,171,222], [215,271,229,280],
  [279,355,286,347], [362,423,354,410], [430,488,418,469], [496,562,476,536],
] as const

export function bounds(pane: typeof panes[number], y: number) {
  const t = (y - 11) / 58
  return [pane[0] + (pane[2] - pane[0]) * t, pane[1] + (pane[3] - pane[1]) * t] as const
}

// Illustrative cycles only. A real assignment state will replace this clock in a later phase.
export function pose(seat: number, time: number) {
  const speed = [1.1, 1.34, .92][seat]!
  const tick = Math.floor(time * 10) / 10
  const t = (tick * speed + seat * 3.7) % 12
  const reading = t >= 8.2
  const mouse = t >= 4 && t < 5.9
  const typing = !reading && !mouse
  const ease = Math.min(1, Math.max(0, Math.min(t - 8.2, 12 - t) * 2.7))
  const key = Math.floor(t * 8) % 4
  return {
    activity: reading ? 'review' : mouse ? 'mouse' : 'type',
    lean: Math.round(-6 * ease + 1.5 * Math.sin(tick * speed * 2 + seat)),
    rise: Math.round(-5 * ease + Math.sin(tick * 2.5 + seat) + (typing && key === 2 ? 1 : 0)),
    wrist: typing ? [0, -3, 1, -1][key]! : 0,
    reach: mouse ? Math.round(12 + 3 * Math.sin(t * 7)) : typing ? key * 2 : -3,
  }
}
