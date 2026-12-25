// Install Pixi's no-eval polyfills so the desktop CSP stays intact.
import 'pixi.js/unsafe-eval'
import { Application, Sprite, Texture } from 'pixi.js'
import { rain, coffee } from './weather'
import { emptyChair, worker } from './worker'
import { cat, furniture, lamps } from './furniture'
import { sampleState } from './motion'
import { desks, width, height } from './layout'
import type { Context } from './pixels'
import { defaultAppearance } from '../../../../../shared/appearance'
import type { Employee } from '../../../../../shared/team'

type Occupants = ReadonlyMap<number, { employee: Employee; department: string }>

// Resolve only the visible row, once per arrangement. Undefined means demo
// art. A null occupant is an actual desk with no employee assigned to it.
function arrangeDesks(count: number, row: number, occupants?: Occupants) {
  return desks(count,row).map(desk => {
    const assigned = occupants?.get(desk.id)
    if (!assigned) return { ...desk, occupant: occupants ? null : undefined }
    const { employee, department } = assigned
    const look = {
      ...(employee.appearance ?? defaultAppearance(employee.id)),
      colour: employee.colour,
    }
    return { ...desk, occupant: { department, look } }
  })
}

export async function createLoft() {
  const app = new Application()
  await app.init({
    width, height, backgroundAlpha: 0, preference: 'canvas',
    autoStart: false, sharedTicker: false, antialias: false,
  })
  const canvas = app.canvas as HTMLCanvasElement
  const layers: Texture[] = []
  let seats = arrangeDesks(12,0)
  let cups: number[] = []
  let time = 0
  let frame = -1
  let simulated = true

  function layer(top: number, rows: number, paint: (c: Context) => void) {
    const source = document.createElement('canvas')
    source.width = width
    source.height = rows
    const c = source.getContext('2d')!
    c.translate(0,-top)
    const texture = Texture.from(source,true)
    layers.push(texture)
    texture.source.scaleMode = 'nearest'
    const sprite = new Sprite(texture)
    sprite.y = top
    app.stage.addChild(sprite)
    return () => {
      c.clearRect(0,top,width,rows)
      paint(c)
      texture.source.update()
    }
  }
  const sky = layer(90,150,c => rain(c,time))
  const light = layer(350,175,lamps)
  const hardware = layer(520,182,c => furniture(c,seats))
  const mugs = layer(540,70,c => coffee(c,time,cups))
  const staff = layer(505,200,c => {
    for (const {id,x,facing,occupant} of seats) {
      c.save()
      c.translate(x-facing*20,598)
      c.scale(.88,.88)
      c.translate(0,-249)
      if (occupant === null) emptyChair(c,id)
      else worker(c,id,time,simulated ? sampleState(id,time) : 'idle',occupant?.look)
      c.restore()
    }
  })
  const foreground = layer(700,60,c => cat(c,time))
  function draw(seconds: number) {
    time += seconds
    sky()
    if (Math.floor(time*10) !== frame) {
      frame = Math.floor(time*10)
      staff()
      mugs()
      foreground()
    }
  }
  light()
  app.ticker.maxFPS = 30
  app.ticker.add((ticker) => draw(ticker.deltaMS / 1000))
  return {
    canvas,
    arrange(count: number, row: number, preview: boolean, occupants?: Occupants) {
      simulated = preview
      seats = arrangeDesks(count,row,occupants)
      cups = seats.filter(s => s.id%3 === 0).map(s => s.x+48)
      hardware()
      frame = -1
      draw(0)
      app.render()
    },
    play(active: boolean) {
      if (active) app.start()
      else app.stop()
      canvas.dataset.playing = String(active)
    },
    destroy() {
      const ticker = app.ticker
      const sources = layers.map(texture => texture.source)
      app.destroy({removeView:true}, {children:true,texture:true,textureSource:true})
      canvas.dataset.released = String(!ticker.started && layers.every(t => t.destroyed) &&
        sources.every(source => source.destroyed))
    },
  }
}
