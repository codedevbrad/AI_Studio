import { useEffect, useRef } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { LoftView } from './layout'
import type { officeDepartments } from './departments'
import { rowSize, groupSize } from '../../../../../shared/seating'

type Props = {
  departments: ReturnType<typeof officeDepartments>
  view: LoftView
  select: (desk: number | null) => void
  active: ReadonlySet<string>
  reduced: boolean
}

export function DepartmentsBar({ departments, view, select, active, reduced }: Props) {
  const strip = useRef<HTMLDivElement>(null)
  const start = view.row * rowSize + view.team * groupSize
  const current = view.team < 0 ? undefined : departments.find(d => d.desks.some(desk =>
    view.desk >= 0 ? desk === view.row * rowSize + view.desk : desk >= start && desk < start + groupSize))
  const behavior = reduced ? 'instant' : 'smooth'
  useEffect(() => {
    const track = strip.current
    const button = track?.querySelector<HTMLElement>('[aria-pressed=true]')
    if (track && button) track.scrollTo({
      left: button.offsetLeft - (track.clientWidth - button.offsetWidth) / 2, behavior,
    })
  }, [current?.id, behavior, departments.length, view.row])
  function scroll(direction: number) {
    const track = strip.current
    if (track) track.scrollBy({ left: direction * track.clientWidth * .75, behavior })
  }
  return (
    <div className="dept-bar" role="group" aria-label="Studio departments">
      <button aria-label="Scroll departments left" onClick={() => scroll(-1)}><ChevronLeft /></button>
      <div ref={strip} className="dept-strip" onWheel={e => {
        if (!e.deltaX && !e.ctrlKey) e.currentTarget.scrollLeft += e.deltaY
      }}>
        <button aria-pressed={view.team < 0} onClick={() => select(null)}>All</button>
        {departments.map(d => {
          const count = d.employees.filter(id => active.has(id)).length
          return <button key={d.id} data-department={d.id} aria-pressed={current === d}
            disabled={!d.desks.length} title={d.desks.length ? d.name : d.name + ' · No assigned desks'}
            onClick={() => select(d.desks[0]!)}>
            {d.name}
            <span data-active={count > 0} aria-label={count + ' active of ' + d.employees.length}>
              {count}/{d.employees.length}
            </span>
          </button>
        })}
      </div>
      <button aria-label="Scroll departments right" onClick={() => scroll(1)}><ChevronRight /></button>
    </div>
  )
}
