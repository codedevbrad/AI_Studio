import type { ReportMode } from '../../../../../shared/activity-state'
import type { Appearance } from '../../../../../shared/appearance'
import { brush, type Context } from './pixels'
import { pose, type Activity } from './motion'

const ink = '#1b1425'
const rim = '#ffc175'

// 11 × 8 silhouettes read at room scale without colour or motion. Draw
// above the monitor in room coordinates so left-facing desks never mirror them.
const signals: Record<ReportMode, { colour: string; icon: string[] }> = {
  typing: {
    colour: '#c2ed82',
    icon: [
      '...........',
      '###########',
      '#.........#',
      '#.#.#.#.#.#',
      '#.........#',
      '#..#####..#',
      '###########',
      '...........',
    ],
  },
  modelling: {
    colour: '#8ce7e4',
    icon: [
      '....###....',
      '..##...##..',
      '##.......##',
      '#.##...##.#',
      '#...###...#',
      '#....#....#',
      '.##..#..##.',
      '...#####...',
    ],
  },
  testing: {
    colour: '#d3b2ff',
    icon: [
      '...........',
      '..#######..',
      '.#.......#.',
      '#..#....#.#',
      '#.###..#..#',
      '#..#...#..#',
      '#..#####..#',
      '.##.....##.',
    ],
  },
  waiting: {
    colour: '#ffd281',
    icon: [
      '.#########.',
      '..#.....#..',
      '..##...##..',
      '....###....',
      '....###....',
      '..##...##..',
      '..#.###.#..',
      '.#########.',
    ],
  },
  attention: {
    colour: '#ff8e7d',
    icon: [
      '....###....',
      '....###....',
      '....###....',
      '....###....',
      '.....#.....',
      '...........',
      '....###....',
      '....###....',
    ],
  },
}

export function reportBadge(c: Context, deskX: number, mode: ReportMode) {
  const { box, tile } = brush(c)
  const { colour, icon } = signals[mode]
  const left = deskX - 26
  tile(ink, left, 505, 32, 25, 4)
  tile(colour, left + 2, 507, 28, 20, 3)
  tile('#251b30', left + 3, 508, 26, 18)
  for (const [row, line] of icon.entries()) {
    for (let i = 0; i < line.length; i++) {
      if (line[i] === '#') box(colour, left + 5 + i * 2, 509 + row * 2, 2, 2)
    }
  }
}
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

type Look = Appearance & { colour: string }

// Mix the employee's chosen base colours with the same warm rim light and
// plum shadows as the room. No canvas filters, gradients or fractional edges.
function shade(base: string, amount: number, light = ink) {
  const rgb = parseInt(base.slice(1),16)
  const target = parseInt(light.slice(1),16)
  let mixed = 0
  for (const shift of [16,8,0]) {
    const from = (rgb >> shift) & 255
    const to = (target >> shift) & 255
    mixed |= Math.round(from + (to-from)*amount) << shift
  }
  return '#' + mixed.toString(16).padStart(6,'0')
}

function fabric(base: string) {
  return [shade(base,.62),shade(base,.31),base,shade(base,.36,'#ffddad'),shade(base,.72,'#ffda90')] as const
}

function characterHead(c: Context, look: Look, t: number) {
  const { box, tile, stroke } = brush(c)
  const { hair, hairColour, skin, headwear, glasses, headphones } = look
  const [deep,shadow,base,lit,edge] = fabric(hairColour)
  const [skinDark,skinShadow,,skinLight] = fabric(skin)
  // The visible cheek, neck and nose face the right edge before the seat flip.
  tile(ink,-14,-19,40,40,6)
  tile(skinShadow,-9,1,23,24,4)
  tile(skin,7,-11,17,30,4)
  box(skinLight,22,-7,2,20)
  box(ink,24,4,4,6)
  box(skinLight,24,4,3,5)
  box(skinShadow,20,10,4,2)
  box(skinDark,21,14,3,1)
  box(ink,20,-4,4,2)
  const blink = t % 4.7 < .13
  box(ink,21,blink ? 4 : 1,2,blink ? 1 : 4)

  // Independent silhouettes keep each cut readable at room scale.
  if (hair === 'long') {
    tile(ink,-22,-6,37,45,5)
    tile(shadow,-20,-4,33,40,5)
    for (let x=-18; x<12; x+=7) {
      const end = 30 + (x+18)%6
      stroke(deep,x,-3,x-3,end,5)
      stroke(base,x+2,1,x,end-4,3)
    }
    stroke(lit,-18,3,-20,28,2)
  } else if (hair === 'bun') {
    tile(ink,-28,-34,25,22,5)
    tile(shadow,-26,-32,21,18,5)
    tile(base,-24,-32,16,11,4)
    box(lit,-22,-32,12,2)
    stroke(edge,-23,-27,-17,-30,2)
    stroke(look.colour,-18,-16,-8,-22,4)
  }

  const bottom = hair === 'crop' ? 12 : 18
  tile(ink,-21,-22,39,22+bottom,6)
  tile(shadow,-19,-20,35,18+bottom,5)
  tile(base,-17,-20,35,23,5)
  box(lit,-11,-20,20,2)
  for (let i=0; i<7; i++) {
    const x = -18+i*5
    const y = -16+((i*3)%5)
    if (hair === 'waves') {
      tile(ink,x-3,bottom-9+i%3,10,11,3)
      tile(shadow,x-2,y+4,10,26+i%4,3)
      tile(base,x-2,y,11,12,3)
      box(lit,x,y+1,5,3)
      box(deep,x+1,bottom-9,4,5)
    } else {
      stroke(shadow,x,y,x+3,y+9,3)
      box(lit,x,y,4,2)
      box(deep,x-1,bottom-6,3,4)
    }
  }
  tile(ink,11,-16,11,13,3)
  tile(base,10,-16,10,11,3)
  if (hair === 'bun') stroke(base,-12,2,-17,20,4)
  tile(skin,10,2,8,11,3)
  box(skinShadow,13,5,3,5)
  box(skinLight,12,3,4,2)
  if (glasses) {
    box(ink,13,-2,14,2)
    box(ink,25,0,2,8)
    box(ink,19,0,1,7)
    box(ink,20,7,6,1)
    box('#ffe599',24,0,1,4)
  }

  const [,dark,cloth,light,trim] = fabric(look.colour)
  if (headwear !== 'none') {
    tile(ink,-22,-26,46,21,6)
    tile(cloth,-20,-24,42,18,5)
    tile(dark,-20,-20,21,14,4)
    box(light,-13,-24,26,3)
    box(trim,17,-21,3,12)
    if (headwear === 'beanie') {
      tile(ink,-24,-11,49,12)
      tile(cloth,-22,-9,45,8)
      for (let x=-19; x<21; x+=5) {
        box(dark,x,-9,2,8)
        box(light,x+2,-9,2,7)
      }
      box(trim,14,-9,7,6)
      box(dark,16,-7,3,2)
    } else {
      tile(ink,6,-11,30,7)
      box(cloth,7,-10,27,4)
      box(trim,15,-10,18,2)
      box(dark,0,-23,2,12)
      tile(trim,11,-19,7,6)
    }
  }
  // Ear cups sit outside a hat. Their trim repeats the jacket or jumper.
  if (headphones) {
    tile(ink,-24,-6,10,20)
    const top = headwear === 'none' ? -24 : -28
    stroke(ink,-20,-4,-11,top,5)
    stroke(ink,-11,top,4,top,5)
    stroke(ink,4,top,14,-4,5)
    stroke('#9c827a',-11,top-1,4,top-1,2)
    stroke('#6c6075',5,top,15,-6,2)
    tile(ink,5,-5,14,22,4)
    tile('#54526a',7,-3,10,18,3)
    tile('#262638',9,-1,7,14)
    box(look.colour,16,-1,2,12)
    box(trim,11,4,3,3)
  }
}

export function emptyChair(c: Context, id: number) {
  c.save()
  if (id % 3 === 2) c.scale(-1,1)
  chair(c)
  c.restore()
}

export function worker(c: Context, id: number, time: number, state: Activity, look?: Look) {
  const seat = [0,1,2,1,2,0,2,0,1,1,0,2][id % 12]!
  const { box, tile, stroke } = brush(c)
  const { lean, rise, wrist, reach, activity } = pose(id,time,state)
  const [shadow, dark, cloth, light, edge] = look ? fabric(look.colour) : palettes[(id*5 + Math.floor(id/3)*2 + Math.floor(id/9)) % palettes.length]!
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
  if (look?.clothing === 'jacket') {
    tile(ink,-19+lean,shoulder-11,38,13,3)
    tile(cloth,-17+lean,shoulder-10,34,10,3)
    box(light,-14+lean,shoulder-8,28,2)
    stroke(shadow,-20+lean,shoulder+2,16+lean,shoulder+2,3)
    stroke(light,-7+lean,shoulder+5,-7+lean,shoulder+18,2)
    box(edge,7+lean,shoulder+6,7,3)
  } else if (look ? look.clothing === 'hoodie' : seat !== 0) {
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
  if (activity === 'modelling') {
    tile(ink, 35, 244, 35, 14)
    tile('#405069', 37, 246, 31, 10)
    stroke('#8ce7e4', 46, 253, hand + 6, y + 8, 2)
    // The nib follows the wrist. Draw the fingers over the shaft.
    stroke(ink, hand - 4, y - 18, hand + 6, y + 8, 5)
    stroke('#baa6c2', hand - 4, y - 18, hand + 5, y + 5, 2)
    box('#8ce7e4', hand - 5, y - 18, 4, 3)
  }
  if (activity === 'testing') {
    const pressed = Math.floor(time * 5 + id) % 3 === 0
    tile(ink, hand - 4, y - 7, 27, 12, 3)
    tile(ink, hand + 14, y, 10, 10, 3)
    tile('#6d5c78', hand - 2, y - 5, 23, 8)
    box('#392e48', hand + 2, y - 3, 7, 2)
    box('#392e48', hand + 4, y - 5, 2, 6)
    box(pressed ? '#fff5be' : '#f994a6', hand + 14, y - 1, 3, 3)
    box('#bcda91', hand + 17, y - 4, 3, 3)
    tile(look?.skin ?? rim, hand + 17, y + 3, 7, 6)
  }
  if (activity === 'attention') {
    tile(ink, hand - 3, y - 14, 12, 18, 3)
    tile(look?.skin ?? rim, hand - 1, y - 12, 8, 15)
    box(look ? shade(look.skin, .35) : '#aa6150', hand + 2, y - 12, 1, 6)
  }
  tile(ink,hand-5,y-4,14,10)
  tile(look ? shade(look.skin,.25) : '#df7950',hand-4,y-3,12,8)
  box(look?.skin ?? rim,hand-3,y-3,9,4)
  box(look ? shade(look.skin,.4,rim) : '#ffd096',hand+6,y,3,3)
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
  if (look) characterHead(c,look,time+id*.73+1)
  else head(c,seat)
  c.restore()
  chair(c)
  c.restore()
}
