import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowRight, Armchair, LocateFixed, RefreshCw, Search, WandSparkles, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { deskLabel, deskLimit, seatPlan } from '../../../../../shared/seating'
import type { TeamSnapshot, TeamMutation } from '../../../../../shared/team'
import { Portrait } from '../../team/Portrait'
import './seating.css'

interface SeatingProps {
  team: TeamSnapshot
  employeeId?: string | undefined
  busy: boolean
  error: string | null
  run: (mutation: TeamMutation) => Promise<boolean>
  close: () => void
  focusDesk: (desk: number) => void
  refresh: () => void
}

const desks = Array.from({ length: deskLimit }, (_, index) => index)
const seatName = (desk: number | null) => (desk === null ? 'Unseated' : deskLabel(desk))

export function SeatingDialog({
  team,
  employeeId,
  busy,
  error,
  run,
  close,
  focusDesk,
  refresh,
}: SeatingProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  // Opening from a profile should target that exact employee, even if two
  // people have the same name. Typing in the search box resumes normal search.
  const [target, setTarget] = useState(employeeId)
  const [query, setQuery] = useState(
    () => team.employees.find((employee) => employee.id === employeeId)?.name ?? '',
  )
  const [unseated, setUnseated] = useState(false)
  const [review, setReview] = useState(false)
  const [draft, setDraft] = useState<{ id: string; desk: number | null; revision: number } | null>(
    null,
  )
  const [notice, setNotice] = useState('')
  const employees = new Map(team.employees.map((person) => [person.id, person]))
  const departments = new Map(team.departments.map((d) => [d.id, d.name]))
  const occupied = new Map<number, string>()
  const plan = review ? seatPlan(team, false) : null
  const roster = team.members.flatMap((member) => {
    const employee = employees.get(member.employeeId)
    if (!employee || employee.archived) return []
    if (member.desk !== null) occupied.set(member.desk, employee.name)
    const department = departments.get(member.departmentId ?? '') ?? 'No department'
    const next = plan?.get(employee.id) ?? null
    return [{ member, employee, department, next }]
  })
  const search = query.trim().toLowerCase()
  const visible = roster.filter(({ member, employee, department, next }) =>
    review
      ? member.desk !== next
      : (!unseated || member.desk === null) &&
        (target
          ? employee.id === target
          : [employee.name, member.role, department].some((text) =>
              text.toLowerCase().includes(search),
            )),
  )

  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])

  useEffect(() => {
    const selector = review ? '[data-seat-back]' : target ? '[data-seat-select]' : 'input[type=search]'
    dialog.current?.querySelector<HTMLElement>(selector)?.focus()
  }, [review, target])

  function toggleReview(value: boolean) {
    setReview(value)
    setNotice('')
  }

  async function save(action: TeamMutation, message: string) {
    setNotice('')
    if (await run(action)) {
      setDraft(null)
      setReview(false)
      setNotice(message)
    }
  }

  return createPortal(
    <dialog
      ref={dialog}
      className="seat-dialog panel"
      aria-labelledby="seat-title"
      aria-busy={busy}
      data-seating-dialog
      onKeyDown={(e) => e.stopPropagation()}
      onCancel={(e) => {
        e.preventDefault()
        e.stopPropagation()
        if (!busy) {
          if (review) toggleReview(false)
          else close()
        }
      }}
    >
      <div className="seat-heading">
        <div>
          <h2 id="seat-title">{review ? 'Review seating changes' : 'Studio seating'}</h2>
          <p>
            <Armchair aria-hidden="true" size={15} /> {occupied.size} of {deskLimit} desks occupied
            · {roster.length - occupied.size} unseated
          </p>
        </div>
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          title="Refresh seating"
          aria-label="Refresh seating"
          onClick={() => {
            toggleReview(false)
            setDraft(null)
            refresh()
          }}
        >
          <RefreshCw />
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          data-seat-close
          aria-label="Close seating"
          onClick={close}
        >
          <X />
        </Button>
      </div>
      {review ? (
        <div className="seat-message">
          <p>
            Group employees by department across both floors. Applying this plan replaces manual
            desk assignments for this game.
          </p>
          <div className="seat-actions">
            <strong>
              {visible.length
                ? visible.length + (visible.length === 1 ? ' change' : ' changes')
                : 'Already arranged'}
            </strong>
            <Button
              size="sm"
              variant="outline"
              data-seat-back
              onClick={() => toggleReview(false)}
              disabled={busy}
            >
              Back
            </Button>
            <Button
              size="sm"
              data-seat-confirm
              disabled={busy || !visible.length}
              onClick={() => void save({ type: 'autoSeat' }, 'Seating arranged by department.')}
            >
              Apply seating
            </Button>
          </div>
        </div>
      ) : (
        <div className="seat-filters">
          <label className="seat-search">
            <Search size={16} aria-hidden="true" />
            <input
              aria-label="Search name, role or department"
              placeholder="Search name, role or department"
              type="search"
              value={query}
              onChange={(event) => {
                setTarget(undefined)
                setQuery(event.currentTarget.value)
              }}
            />
          </label>
          <label className="seat-filter">
            <input
              type="checkbox"
              data-seat-unseated
              checked={unseated}
              onChange={(event) => setUnseated(event.currentTarget.checked)}
            />{' '}
            Unseated only
          </label>
          <Button
            size="sm"
            variant="outline"
            data-seat-auto
            disabled={!roster.length || busy}
            onClick={() => toggleReview(true)}
          >
            <WandSparkles />
            Auto-arrange
          </Button>
        </div>
      )}
      {error ? (
        <p className="seat-error" role="alert">
          {error}
        </p>
      ) : (
        !review &&
        roster.length > 0 && (
          <p className="seat-note" role="status" data-saved={!!notice}>
            {notice ||
              (occupied.size === deskLimit
                ? 'All desks are occupied. Unseat someone to free a desk.'
                : 'Choose a desk or Unseated and save one move at a time.')}
          </p>
        )
      )}
      <div className="seat-roster" key={review ? 'preview' : 'roster'}>
        {!visible.length && (
          <p className="seat-empty">
            {review
              ? 'No desk changes to apply.'
              : !roster.length
                ? 'Recruit employees on the Team page to assign their desks.'
                : search
                  ? 'No employees match these filters.'
                  : 'Everyone has a desk.'}
          </p>
        )}
        {visible.map(({ member, employee, department, next }) => {
          const { id, name } = employee
          const { desk } = member
          const selected = draft?.id === id && draft.revision === team.revision ? draft.desk : desk
          return (
            <div
              role="group"
              aria-label={name}
              data-seat-employee={id}
              key={id}
              className="seat-row"
            >
              <div className="seat-person">
                <Portrait
                  name={name}
                  id={id}
                  appearance={employee.appearance}
                  colour={employee.colour}
                />
                <div>
                  <strong title={name}>{name}</strong>
                  <span title={department + ' · ' + member.role}>
                    {department} · {member.role}
                  </span>
                </div>
              </div>
              {review ? (
                <div className="seat-change">
                  <span>{seatName(desk)}</span>
                  <ArrowRight aria-hidden="true" size={15} />
                  <strong>{seatName(next)}</strong>
                </div>
              ) : (
                <div className="seat-picker">
                  <select
                    aria-label={'Desk for ' + name}
                    value={selected ?? ''}
                    data-seat-select={id}
                    disabled={busy}
                    onChange={(event) => {
                      const value = event.currentTarget.value
                      setDraft({
                        id,
                        revision: team.revision,
                        desk: value === '' ? null : Number(value),
                      })
                      setNotice('')
                    }}
                  >
                    <option value="">Unseated</option>
                    {desks.map((index) => {
                      const occupant = index === desk ? undefined : occupied.get(index)
                      return (
                        <option key={index} disabled={occupant !== undefined} value={index}>
                          {deskLabel(index)}
                          {occupant ? ' · ' + occupant : ''}
                        </option>
                      )
                    })}
                  </select>
                  <Button
                    size="sm"
                    variant={selected === desk ? 'outline' : 'default'}
                    data-seat-save={id}
                    aria-label={'Save seating for ' + name}
                    disabled={
                      busy || selected === desk || (selected !== null && occupied.has(selected))
                    }
                    onClick={() =>
                      void save(
                        { type: 'seat', employeeId: id, desk: selected },
                        name + ' · ' + seatName(selected),
                      )
                    }
                  >
                    Save
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy || desk === null || selected !== desk}
                    aria-label={'Find ' + name + ' in the studio'}
                    title={
                      selected !== desk
                        ? 'Save your move first'
                        : desk === null
                          ? 'Assign a desk to locate this employee'
                          : 'Find in studio'
                    }
                    data-seat-find={id}
                    onClick={() => desk !== null && focusDesk(desk)}
                  >
                    <LocateFixed />
                    Find
                  </Button>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </dialog>,
    document.body,
  )
}
