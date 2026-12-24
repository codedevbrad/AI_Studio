import { brush, type Context } from './pixels'
import { pose, type Activity } from './motion'

const ink = '#1b1425'
const rim = '#ffc175'
const palettes = [
  ['#452637','#874253','#b45956','#e88963','#ffbc7a'],
  ['#142431','#253b3a','#405548','#65805a','#bec779'],
  ['#2f203b','#493354','#715075','#956382','#f49e85'],
  ['#231b34','#32304c','#46557d','#6487ae','#ffbc87'],
  ['#6b392f','#ac532e','#d97736','#e5a849','#ffdb8a'],
  ['#59404e','#93675f','#c59c88','#e6c6ad','#ffdd96'],
] as const

function chair(c: Context) {
  const { box, tile, stroke } = brush(c)
  c.fillStyle = '#1a0d2166'
  c.beginPath()
  c.ellipse(-3,344,47,6,0,0,Math.PI*2)
  c.fill()
  for (const x of [-34,-15,15,34]) {
    const end = Math.abs(x) === 34 ? 335 : 342
    stroke(ink,-3,329,x,end,5)
    stroke('#58424a',-3,327,x,end-2,2)
    tile(ink,x-4,end,8,7)
    box('#5c495b',x-3,end+1,3,3)
  }
  box(ink,-8,305,11,27)
  box('#59505c',-6,308,3,20)
  tile(ink,-30,298,61,14,4)
  tile('#453247',-27,300,56,7)
  box('#766073',-27,302,45,1)
  box(ink,30,278,5,25)
  tile(ink,22,275,20,6)
  box('#815960',24,275,16,2)
  tile(ink,-35,255,58,47,5)
  tile('#534055',-33,257,54,42,4)
  tile('#332a41',-32,258,51,39,4)
  tile('#3e324c',-30,259,46,34,4)
  for (const x of [-27,12]) {
    box('#4b3c55',x,263,1,25)
    box('#362a40',x+1,263,1,25)
  }
  box('#82616a',-30,257,46,1)
  box('#986359',20,261,1,28)
  box('#2d2037',-27,291,40,4)
  tile(ink,-14,286,16,20)
  box('#55475d',-11,288,9,12)
  box('#242033',-9,291,5,18)
}

function head(c: Context, seat: number) {
  const { box, tile, stroke } = brush(c)
  const hair = seat === 0 ? '#522234' : '#251927'
  const mid = seat === 0 ? '#943a3c' : '#432635'
  const shine = seat === 0 ? '#da6c42' : '#754135'
  tile(ink,-15,-21,40,41,5)
  tile('#b46048',4,-13,20,34,4)
  tile('#fca563',14,-10,10,26)
  box('#ffc481',22,-7,2,21)
  box(ink,21,1,3,2)
  box('#f79054',23,5,3,4)
  tile(ink,-20,-23,41,44,5)
  tile(hair,-18,-21,38,40,5)
  tile(mid,-15,-21,34,24,4)
  // Layer the fringe and locks behind the headphones.
  for (let i=0;i<8;i++) {
    const x = -16+i*5
    const y = -16+Math.round(Math.sin(i*4)*3)
    tile(hair,x-3,y+5,10,20,3)
    tile(mid,x-2,y,9,13,3)
    box(shine,x,y+1,4,2)
    box(ink,x-2,12+i%3*2,4,7)
  }
  tile('#f1915c',12,2,7,10)
  box('#923e3b',14,5,3,4)
  if (seat === 0) {
    tile(ink,-23,-34,26,21,5)
    tile(mid,-21,-32,22,17,4)
    tile(hair,-20,-28,18,12,4)
    box('#f99853',-16,-32,10,2)
    stroke(shine,-17,-27,-12,-30,2)
    box('#fec060',-12,-22,10,3)
    stroke(hair,-12,-8,-17,21,6)
    box(mid,-17,8,3,12)
    box('#ffce75',16,12,2,5)
    box('#42223b',17,-2,9,2)
    box('#42223b',24,0,2,6)
    box('#ffe599',23,0,1,3)
  } else if (seat === 1) {
    tile(ink,-23,-5,10,20)
    stroke(ink,-18,-5,-11,-23,5)
    stroke(ink,-11,-23,6,-24,5)
    stroke(ink,6,-24,16,-4,5)
    stroke('#aa8070',-11,-25,6,-26,2)
    stroke('#ad7966',7,-25,17,-6,2)
    stroke('#46465e',3,-21,12,-3,2)
    tile(ink,6,-6,15,23,4)
    tile('#54526a',8,-4,11,18,3)
    tile('#262638',10,-2,8,14)
    box('#f6ad64',18,-2,2,12)
    box('#b0d6a5',12,3,3,3)
  } else {
    tile(ink,-21,-25,44,25,5)
    tile('#c86231',-19,-23,40,21,5)
    box('#fdac45',-14,-23,26,3)
    tile(ink,-23,-9,47,12)
    tile('#e57933',-21,-8,44,9)
    for (let x=-18; x<21; x+=5) {
      box('#924332',x,-7,2,8)
      box(x>0 ? '#ffbd51' : '#fd9141',x+2,-7,2,7)
    }
    box('#ffe390',14,-7,7,6)
    box('#815064',16,-5,3,2)
  }
}

export function worker(c: Context, id: number, time: number, state: Activity) {
  const seat = [0,1,2,1,2,0,2,0,1,1,0,2][id % 12]!
  const { box, tile, stroke } = brush(c)
  const { lean, rise, wrist, reach, activity } = pose(id,time,state)
  const [shadow, dark, cloth, light, edge] = palettes[(id*5 + Math.floor(id/3)*2 + Math.floor(id/9)) % palettes.length]!
  c.save()
  if (id % 3 === 2) c.scale(-1,1)
  // Bent legs and sneakers behind the seat.
  for (const x of [-6,22]) {
    stroke(ink,x,296,x+12,318,16)
    stroke('#3d3043',x,296,x+12,318,12)
    tile(ink,x+6,316,22,10)
    box('#b77864',x+9,318,14,4)
    box('#ddb188',x+7,323,20,2)
  }
  const shoulder = 237 + rise
  const left = -29 + lean
  const offHand = activity === 'type' ? wrist : 0
  stroke(ink,left+8,shoulder,left,261-offHand,16)
  stroke(dark,left+8,shoulder,left,261-offHand,12)
  stroke(light,left+3,shoulder,left-4,255-offHand,3)
  tile(ink,-25+lean,shoulder-8,52,67,6)
  tile(cloth,-23+lean,shoulder-6,48,62,5)
  tile(dark,-21+lean,shoulder,40,47,5)
  box(shadow,-15+lean,shoulder+6,20,26)
  tile(ink,-17+lean,shoulder-14,36,14,3)
  tile(light,-15+lean,shoulder-12,32,11,3)
  if (seat !== 0) {
    tile(shadow,-24+lean,shoulder-10,43,19,5)
    tile(cloth,-22+lean,shoulder-9,40,15,5)
    stroke(light,-20+lean,shoulder-7,-5+lean,shoulder+2,3)
    stroke(dark,-16+lean,shoulder-2,6+lean,shoulder+4,2)
    stroke(edge,5+lean,shoulder+2,16+lean,shoulder-4,2)
  } else {
    for (let i=-18;i<=12;i+=6) {
      box('#ffcc96',i+lean,shoulder+4,3,3)
      box('#ea9871',i+lean+2,shoulder+7,3,3)
    }
  }
  // The wrist travels between the keyboard and mouse, while the elbow stays planted.
  const hand = 46 + reach
  const y = 248 + wrist
  const elbow = 31 + lean + Math.round(reach/3)
  if (activity === 'mouse') tile(ink,hand-3,y,12,6)
  tile(ink,hand-5,y-4,14,10)
  tile('#df7950',hand-4,y-3,12,8)
  box(rim,hand-3,y-3,9,4)
  box('#ffd096',hand+6,y,3,3)
  for (const [color,size] of [[ink,16],[dark,12],[cloth,9]] as const) {
    stroke(color,19+lean,shoulder,elbow,265,size)
    stroke(color,elbow,265,hand-6,y+3,size-2)
  }
  stroke(light,22+lean,shoulder-2,elbow+3,259,3)
  stroke(edge,21+lean,shoulder-4,24+lean,shoulder+2,2)
  stroke(light,elbow+1,260,hand-7,y-1,3)
  stroke(shadow,hand-11,y,hand-5,y+7,4)
  stroke(light,hand-10,y,hand-5,y+5,2)
  c.save()
  c.translate(lean+2,208+rise)
  head(c,seat)
  c.restore()
  chair(c)
  c.restore()
}
