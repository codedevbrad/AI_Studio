export const loftChannel = 'studio:loft'

export interface LoftView {
  count: number
  row: number
  team: number
  desk: number
  x: number
  y: number
  zoom: number
}

export const defaultView: LoftView = {count:12, row:0, team:-1, desk:-1, x:.5, y:.5, zoom:1}

export function validView(value: unknown): value is LoftView {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const v = value as LoftView
  if (Object.keys(v).length !== Object.keys(defaultView).length ||
      Object.keys(defaultView).some(k => !Object.hasOwn(v,k))) return false
  const {count,row,team,desk,x,y,zoom} = v
  const seats = Math.min(12,count-row*12)
  return [count,row,team,desk].every(Number.isInteger) &&
    count >= 0 && count <= 48 && row >= 0 && (seats > 0 || (count === 0 && row === 0)) &&
    team >= -1 && team < Math.ceil(seats/3) &&
    (desk === -1 || (desk >= 0 && desk < seats && Math.floor(desk/3) === team)) &&
    [x,y,zoom].every(Number.isFinite) && zoom >= 1 && zoom <= 4 &&
    x >= 0 && x <= 1 && y >= 0 && y <= 1
}
