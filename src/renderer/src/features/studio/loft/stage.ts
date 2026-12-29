// Install Pixi's no-eval polyfills so the desktop CSP stays intact.
import 'pixi.js/unsafe-eval'
import { Application, Sprite, Texture } from 'pixi.js'
import { rain, coffee } from './weather'
import { emptyChair, reportBadge, worker } from './worker'
import { cat, furniture, lamps } from './furniture'
import { deskActivity, sampleState, type Activity } from './motion'
import { desks, width, height } from './layout'
import type { Context } from './pixels'
import { defaultAppearance, type Appearance } from '../../../../../shared/appearance'
import type { Employee } from '../../../../../shared/team'
import type { ReportMode } from '../../../../../shared/activity-state'
import type { Occupants } from './occupancy'

// Undefined means demo art. Null marks a vacant desk in an actual project.
type Seat = ReturnType<typeof desks>[number] & {
  occupant: {
    department: string
    employee: Employee
    look: Appearance & { colour: string }
  } | null | undefined
  activity: Activity
  report: ReportMode | null
}

function sameLook(a: Employee, b: Employee) {
  return a === b || (
    a.id === b.id && a.colour === b.colour &&
    (a.appearance === b.appearance || JSON.stringify(a.appearance) === JSON.stringify(b.appearance))
  )
}

export async function createLoft() {
  const app = new Application()
  await app.init({
    width, height, backgroundAlpha: 0, preference: 'canvas',
    autoStart: false, sharedTicker: false, antialias: false,
  })
  const canvas = app.canvas as HTMLCanvasElement
  const layers: Texture[] = []
  let seats: Seat[] = []
  let capacity = -1
  let floorRow = -1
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
  function paintStaff(c: Context, row: Seat[]) {
    for (const {id,x,facing,occupant,activity,report} of row) {
      if (!simulated && report) reportBadge(c, x, report)
      c.save()
      c.translate(x-facing*20,598)
      c.scale(.88,.88)
      c.translate(0,-249)
      if (occupant === null) emptyChair(c,id)
      else worker(c,id,time,simulated ? sampleState(id,time) : activity,occupant?.look)
      c.restore()
    }
  }
  const staff = layer(505,200,c => paintStaff(c,seats))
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
    // Retain the departing row for one pan. Share the animation clock and
    // drawing routines without creating another Pixi application or ticker.
    departingRow(target: HTMLCanvasElement) {
      const previous = seats
      const mugs = cups
      target.width = width
      target.height = height
      const c = target.getContext('2d')!
      const render = () => {
        c.clearRect(0,0,width,height)
        rain(c,time)
        lamps(c)
        furniture(c,previous)
        coffee(c,time,mugs)
        paintStaff(c,previous)
        cat(c,time)
      }
      render()
      app.ticker.add(render)
      return () => { app.ticker.remove(render) }
    },
    arrange(count: number, row: number, preview: boolean, occupants?: Occupants) {
      const layout = count !== capacity || row !== floorRow
      let furnitureChanged = layout
      let workersChanged = layout || preview !== simulated
      if (layout) {
        capacity = count
        floorRow = row
        seats = desks(count, row).map(desk => ({
          ...desk, occupant: undefined, activity: 'idle', report: null,
        }))
        cups = seats.filter(s => s.id%3 === 0).map(s => s.x+48)
      }
      simulated = preview
      for (const seat of seats) {
        const next = occupants?.get(seat.id)
        const before = seat.occupant
        if (!next) {
          const empty = occupants ? null : undefined
          if (before !== empty) furnitureChanged = workersChanged = true
          seat.occupant = empty
          seat.activity = 'idle'
          seat.report = null
          continue
        }
        const { employee, department, status, state } = next
        if (before?.department !== department) furnitureChanged = true
        if (!before || before.department !== department || !sameLook(before.employee, employee)) {
          const look = {
            ...(employee.appearance ?? defaultAppearance(employee.id)),
            colour: employee.colour,
          }
          seat.occupant = { employee, department, look }
          workersChanged = true
        }
        const activity = deskActivity(seat.id, 0, false, status, state)
        const report = state?.origin === 'report' ? state.mode : null
        if (!preview && (seat.activity !== activity || seat.report !== report)) workersChanged = true
        seat.activity = activity
        seat.report = report
      }
      if (!workersChanged && !furnitureChanged) return
      if (furnitureChanged) hardware()
      if (layout) {
        frame = -1
        draw(0)
      } else if (workersChanged) {
        // Paint the current instant directly. Never start the ticker or advance
        // weather, steam or the cat to show a newly reported pose while paused.
        staff()
      }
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
