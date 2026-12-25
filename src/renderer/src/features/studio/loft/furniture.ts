import { brush, type Context } from './pixels'
import { centers, type desks } from './layout'

type Seats = Array<ReturnType<typeof desks>[number] & {
  occupant?: { department: string } | null | undefined
}>

// The demo keeps its four original monitor styles. Real desks follow the
// assigned department, including when one department spans several groups.
const demoThemes = ['landscape', 'diagram', 'waveform', 'code'] as const
function monitorTheme(department: string) {
  if (/\b(audio|music|sound)\b/i.test(department)) return 'waveform'
  if (/\b(art|animation|world|lighting|environment)\b/i.test(department)) return 'landscape'
  if (/\b(engineering|ai|code|programming|gameplay|qa)\b/i.test(department)) return 'code'
  return 'diagram'
}

export function furniture(c: Context, seats: Seats) {
  const {box,tile,stroke} = brush(c)
  for (const [i,center] of centers.entries()) {
    if (!seats.some(s => s.team === i)) continue
    const start = center-159
    box('#4c2323',start,604,318,10)
    box('#db8240',start,603,318,3)
    for (const x of [start+2,center+119]) {
      box('#281725',x,614,38,65)
      for (let d=0;d<3;d++) {
        const y=617+d*20
        box('#6c362d',x+3,y,32,18)
        box('#995338',x+3,y,32,2)
        box('#2e1a25',x+11,y+7,16,4)
        box('#dd9252',x+11,y+7,16,1)
      }
    }
    box('#78393b88',start,684,318,12)
    box('#cf846055',start,687,318,2)
    for(let x=start;x<start+316;x+=8) box('#f6a86288',x,693,3,2)
  }
  for (const {x,team,id,occupant} of seats) {
    tile('#1c1324',x-46,530,92,55,3)
    box('#56425b',x-43,532,86,2)
    box(occupant === null ? '#1c192b' : '#332641',x-42,535,84,45)
    box('#211629',x-5,584,10,9)
    box('#201725',x-22,591,44,3)
    box('#2e2132',x-30,595,60,7)
    for (let k=0;k<14;k++) box('#947382',x-28+k*4,596,3,2)
    if (occupant === null) {
      box('#292139',x-40,537,80,2)
      box('#965754',x+36,581,3,1)
      continue
    }
    const display = occupant ? monitorTheme(occupant.department) : demoThemes[team]
    const colors = ['#fbb07d','#7fc2ca','#cb98f0','#b9dc62']
    if (display === 'landscape') {
      for (let y=0;y<15;y++) {
        box('rgb('+(90+y*9)+',85,'+(157-y*3)+')',x-42,535+y*3,84,3)
      }
      tile('#ffe9a0',x+15-id*9%38,545,13,13,3)
      for (let i=-42;i<42;i+=3) {
        const h=9+Math.round(7*Math.sin(i/8+id)+3*Math.cos(i))
        box('#432d57',x+i,580-h,3,h)
      }
      box('#251931',x-18,549,9,26)
      box('#251931',x-10,558,15,14)
      for (const j of [550,557,564]) box('#ffbc7f',x-15,j,2,3)
    } else if (display === 'diagram') {
      for (let i=0;i<4;i++) {
        const u = x-38+i*21
        const y = 541+(i+id)%3*11
        if (i<3) stroke('#cdadc4',u+6,y+4,u+27,545+(i+id+1)%3*11,1)
        box(colors[i]!,u,y,14,10)
        box('#343141',u+2,y+2,10,6)
      }
    } else if (display === 'waveform') {
      for (let i=0;i<40;i++) {
        const h = Math.round(1+Math.abs(Math.sin(i+id)*Math.cos(i*.18))*12)
        box('#cea4ea',x-40+i*2,551-h,1,h*2)
        box(colors[i%4]!,x-40+i*2,568,2,3)
      }
    } else {
      for (let i=0;i<9;i++) {
        box(colors[i%4]!,x-35+i%3*5,540+i*4,17+(i*29+id)%43,2)
      }
    }
  }
}

export function lamps(c: Context) {
  for (const x of [273,643,1066,1482]) {
    const light=c.createRadialGradient(x,384,2,x,384,130)
    light.addColorStop(0,'#ffb93652')
    light.addColorStop(1,'#ff872800')
    c.fillStyle=light
    c.fillRect(x-130,354,260,165)
  }
}

export function cat(c: Context, time: number) {
  const {box,tile,stroke}=brush(c)
  c.save()
  c.translate(1086,730)
  tile('#3f2235',-38,2,79,18,6)
  const breath=Math.round(Math.sin(time*2))
  tile('#783633',-21,-11+breath,52,28,6)
  tile('#db7942',-19,-13+breath,48,26,6)
  for (const x of [0,9,18]) box('#9c4433',x,-12+breath,4,10)
  tile('#f09b52',-31,-8,26,20,4)
  for (const x of [-30,-13]) {
    box('#d77946',x,-14,7,9)
    box('#f6b576',x+2,-12,3,6)
    box('#462237',x+1,0,5,2)
  }
  tile('#ffdfa2',-25,5,14,8)
  box('#712e32',-20,4,4,3)
  stroke('#c06039',25,8,10,13,8)
  stroke('#e88742',10,13,-4,12+Math.round(Math.sin(time*1.6)*2),7)
  box('#ffe3ae',-8,10+Math.round(Math.sin(time*1.6)*2),6,6)
  c.restore()
}
