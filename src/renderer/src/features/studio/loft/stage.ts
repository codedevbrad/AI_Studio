// Installs Pixi's no-eval polyfills so the desktop CSP stays intact.
import 'pixi.js/unsafe-eval'
import { Application, Sprite, Texture } from 'pixi.js'
import { rain, coffee } from './weather'
import { worker } from './worker'
import type { Context } from './pixels'

export async function createLoft() {
  const app = new Application()
  await app.init({
    width: 640, height: 360, backgroundAlpha: 0, preference: 'canvas',
    autoStart: false, sharedTicker: false, antialias: false,
  })
  const canvas = app.canvas as HTMLCanvasElement
  function layer(draw: (context: Context, time: number) => void) {
    const source = document.createElement('canvas')
    source.width = 640
    source.height = 360
    const c = source.getContext('2d')!
    const texture = Texture.from(source, true)
    texture.source.scaleMode = 'nearest'
    app.stage.addChild(new Sprite(texture))
    return (time: number) => {
      c.clearRect(0,0,640,360)
      draw(c,time)
      texture.source.update()
    }
  }
  const weather = layer(rain)
  const mugs = layer(coffee)
  const staff = layer((c,time) => {
    for (let seat=0;seat<3;seat++) worker(c,seat,time)
  })
  let time = 0
  function draw(seconds: number) {
    const lastPose = Math.floor(time*10)
    time += seconds
    weather(time)
    mugs(time)
    if (time === 0 || Math.floor(time*10) !== lastPose) staff(time)
  }
  app.ticker.maxFPS = 30
  app.ticker.add((ticker) => draw(ticker.deltaMS / 1000))
  draw(0)
  app.render()
  return {
    canvas,
    play: (active: boolean) => {
      if (active) app.start()
      else app.stop()
      canvas.dataset.playing = String(active)
    },
    destroy: () => app.destroy({removeView:true}, {children:true,texture:true,textureSource:true}),
  }
}
