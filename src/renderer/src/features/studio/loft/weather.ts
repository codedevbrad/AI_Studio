import { bounds, panes } from './motion'
import { brush, type Context } from './pixels'

// Fixed seeds give each pane its own drops and keep paused frames reproducible.
function noise(n: number) {
  const value = Math.sin(n * 31.71 + 21.53) * 17351
  return value - Math.floor(value)
}

export function rain(c: Context, time: number) {
  const { box, stroke } = brush(c)
  for (const [i, pane] of panes.entries()) {
    c.save()
    c.beginPath()
    c.moveTo(pane[0],11)
    c.lineTo(pane[1],11)
    c.lineTo(pane[3],69)
    c.lineTo(pane[2],69)
    c.clip()
    box('#25286035',70,11,500,58)
    for (let j=0; j<60; j++) {
      const seed = i*150+j
      const cycle = time * (.85 + noise(seed + 87) * 2) + noise(seed)
      const age = cycle % 1
      const y = Math.floor(11 + 58 * age)
      const x = Math.floor(pane[0] - 22 + noise(seed + 3000 + Math.floor(cycle) * 53)*122 - age*9)
      stroke(j%3 ? '#d7dcff66' : '#c6cafaab',x,y,x+1,y-3-j%6,1)
      if (j < 14) {
        const drop = (time * (.19 + noise(seed)*.24) + noise(seed+92)) % 1
        const h = Math.floor(11 + drop * 57)
        const [left,right] = bounds(pane,h)
        const u = Math.round(left+(right-left)*noise(seed+14))
        stroke('#e2ecff52',u,h,u+Math.sign(pane[0]-300)*2,h-9,1)
        box('#eeebffb5',u,h,1,2)
      }
      if (age > .91 && j%2 === 0) {
        const d = Math.floor((age-.91)*45)
        box('#eff6ffca',x-d,67-d%3,2,1)
        box('#d5e1ffac',x+d,68-d%3,1,1)
      }
    }
    c.restore()
  }
}

export function coffee(c: Context, time: number) {
  const { box, tile } = brush(c)
  for (const x of [212,410]) {
    const y = 249
    box('#70353588',x-9,y+1,22,2)
    tile('#63343a',x+4,y-10,8,9,1)
    tile('#ffd793',x+5,y-9,6,7,1)
    box('#985131',x+6,y-7,4,4)
    tile('#542c37',x-7,y-12,15,15)
    tile('#e79765',x-6,y-11,13,13)
    box('#ffdc99',x-5,y-10,9,11)
    box('#fff2c8',x-5,y-10,2,10)
    box('#fff6cd',x-6,y-11,13,2)
    box('#542528',x-5,y-11,11,1)
    box('#874438',x-2,y-7,4,3)
    for (let j=0; j<3; j++) {
      const t = (time * (.38 + (x%7)*.025) + x/32 + j/3)%1
      for (let k=0; k<11; k++) {
        const h = t*33-k
        if (h <= 0) continue
        const drift = Math.sin(h*.34-time*2+x)*(.7+h*.12) + Math.cos(x+time*2)*2
        c.globalAlpha = (1-t)*.94*(1-k/15)
        box('#fff2d7',x+drift,y-12-h,3,1)
      }
    }
    c.globalAlpha = 1
  }
}
