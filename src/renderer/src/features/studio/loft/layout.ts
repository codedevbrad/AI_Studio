import { defaultView, type LoftView } from '../../../../../shared/loft'
export { defaultView, type LoftView }
export const teams = ['World Art', 'Design', 'Audio', 'Gameplay']
export const centers = [268,647,1049,1458]
export const width = 1672
export const height = 941

export function desks(count: number, row: number) {
  return Array.from({length:Math.min(12,count-12*row)}, (_,i) => {
    const team = Math.floor(i/3)
    const x = centers[team]! + (i%3-1)*103
    return {id: row*12+i, team, x, facing: i%3 === 2 ? -1 : 1}
  })
}
export function camera(v: LoftView, zoom: number, x: number, y: number): LoftView {
  const z = Math.min(4,Math.max(1,zoom))
  const clamp = (n: number) => Math.max(.5/z, Math.min(1-.5/z,n))
  return {...v, x:clamp(x), y:clamp(y), zoom:z}
}
export function focus(v: LoftView, team: number, desk = -1) {
  if (team < 0) return {...defaultView, count:v.count, row:v.row}
  return camera({...v,team,desk}, 3.35, centers[team]!/width, .59)
}
export function cycle(v: LoftView, step: number) {
  const total = Math.ceil(v.count/3)
  if (!total) return v
  const from = v.team < 0 ? (step > 0 ? -1 : 0) : v.team
  const next = (v.row*4 + from + step + total)%total
  return focus({...v,row:Math.floor(next/4)}, next%4)
}

// Coordinates are fractions of one attic, relative to the destination view.
// Keep both edges touching throughout the pan, even when starting zoomed out.
export function rowTravel(from: LoftView, to: LoftView) {
  const side = Math.sign(to.row - from.row)
  if (!side || to.team < 0 || from.count !== to.count) return null
  const scale = from.zoom / to.zoom
  const x = to.x - from.x * scale
  const y = to.y - from.y * scale
  const duration = Math.abs((side + to.x - from.x) * to.zoom) > 2 ? 950 : 420
  return { side, scale, x, y, duration }
}
