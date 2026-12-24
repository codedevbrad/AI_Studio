export type Context = CanvasRenderingContext2D

// Rasterize hard edges in whole pixels, including the diagonals of arms and furniture.
export function brush(c: Context) {
  function box(color: string, x: number, y: number, w: number, h: number) {
    c.fillStyle = color
    c.fillRect(Math.round(x), Math.round(y), w, h)
  }
  function tile(color: string, x: number, y: number, w: number, h: number, cut = 2) {
    box(color,x + cut,y,w - cut * 2,h)
    box(color,x,y + cut,w,h - cut * 2)
    if (cut > 2) box(color,x + 1,y + 1,w - 2,h - 2)
  }
  function stroke(color: string, x: number, y: number, a: number, b: number, size: number) {
    const n = Math.max(1, Math.abs(a - x), Math.abs(b - y))
    const r = Math.floor(size/2)
    for (let i=0; i<=n; i++) box(color,x+(a-x)*i/n-r,y+(b-y)*i/n-r,size,size)
  }
  return { box, tile, stroke }
}
