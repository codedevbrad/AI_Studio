import type { rowTravel } from './layout'

type Stage = Awaited<ReturnType<typeof import('./stage').createLoft>>

export function panRows(host: HTMLDivElement, stage: Stage, travel: NonNullable<ReturnType<typeof rowTravel>>) {
  const frame = host.parentElement!
  const outgoing = document.createElement('div')
  outgoing.className = 'loft-outgoing'
  outgoing.setAttribute('aria-hidden', 'true')
  outgoing.style.cssText = host.style.cssText
  const canvas = document.createElement('canvas')
  outgoing.append(host.querySelector('img')!.cloneNode(), canvas)
  const release = stage.departingRow(canvas)
  frame.dataset.travelling = 'true'
  host.after(outgoing)
  const options = { duration: travel.duration, easing: 'cubic-bezier(.38,0,.25,1)', fill: 'both' as const }
  const { side, scale, x, y } = travel
  const slide = (el: HTMLElement, offset: number) => el.animate([
    { transform: `translate(${100*(x + offset*scale)}%, ${100*y}%) scale(${scale})` },
    { transform: `translate(${100*(offset-side)}%, 0%) scale(1)` },
  ], options)
  const leaving = slide(outgoing, 0)
  const arriving = slide(host, side)
  function stop() {
    if (!outgoing.parentElement) return
    arriving.cancel()
    leaving.cancel()
    outgoing.remove()
    release()
    delete frame.dataset.travelling
  }
  arriving.onfinish = stop
  return stop
}
