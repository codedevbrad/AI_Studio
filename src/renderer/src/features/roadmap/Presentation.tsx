import { phaseGroups } from '../../../../shared/phase-groups'
import { useState } from 'react'
import { Check, ChevronDown, Circle, CircleCheck, CircleDashed, ListChecks } from 'lucide-react'
import type { PhasePlan } from '../../../../shared/roadmap'
import type { PhaseState } from '../../../../shared/game-roadmap'
import { Summit } from './Summit'
import './roadmap.css'

export type VisualPlan = Omit<PhasePlan, 'status'> & { status: PhaseState | 'Current'; id?: string }
type Filter = 'All' | 'To do' | 'Done'
export function doneCount(plan: VisualPlan) {
  return plan.checks.filter((item) => item.done).length
}

// Keep Markdown inert. The briefs use backticks for file names and commands.
export function InlineText({ text }: { text: string }) {
  return text
    .split(/(`[^`]+`)/g)
    .map((part, i) => (i % 2 ? <code key={i}>{part.slice(1, -1)}</code> : part))
}

export function Progress({ plans }: { plans: VisualPlan[] }) {
  const finished = plans.filter((phase) => phase.status === 'Complete').length
  const checks = plans.flatMap((phase) => phase.checks)
  const done = checks.filter((item) => item.done).length
  return (
    <section className="road-progress" aria-label="Overall progress">
      <span>
        <strong>
          {finished} of {plans.length}
        </strong>{' '}
        phases complete
      </span>
      <div className="road-meter" aria-hidden="true">
        {plans.map((phase) => (
          <i key={phase.number} data-state={phase.status} />
        ))}
      </div>
      <span>
        <CircleCheck className="text-primary" />
        <strong>{done}</strong> done
      </span>
      <span>
        <Circle />
        <strong>{checks.length - done}</strong> to do
      </span>
    </section>
  )
}

export function PhaseList({
  plans,
  selected,
  select,
}: {
  plans: VisualPlan[]
  selected: string
  select: (id: string) => void
}) {
  const groups = phaseGroups(plans)
  const [collapsed, setCollapsed] = useState<string[]>([])
  const activeGroup = groups.find((g) => g.children.some((p) => (p.id ?? p.number) === selected))
    ?.parent.number
  const [previous, setPrevious] = useState(selected)
  if (previous !== selected) {
    setPrevious(selected)
    if (activeGroup) setCollapsed(collapsed.filter((key) => key !== activeGroup))
  }

  function row(plan: VisualPlan) {
    const Icon =
      plan.status === 'Complete'
        ? Check
        : plan.status === 'Current' || plan.status === 'In progress'
          ? CircleDashed
          : Circle
    return (
      <button
        type="button"
        data-phase={plan.number}
        data-phase-id={plan.id}
        data-state={plan.status}
        aria-pressed={selected === (plan.id ?? plan.number)}
        onClick={() => select(plan.id ?? plan.number)}
        title={plan.id ? plan.status + ' · ' + plan.title : plan.outcome}
      >
        <span className="road-node">
          <Icon aria-hidden="true" />
        </span>
        <span className="sr-only">{plan.status} phase </span>
        <span className="road-number">{plan.number}</span>
        <span>{plan.title}</span>
        <span className="road-count">
          {doneCount(plan)}/{plan.checks.length}
        </span>
      </button>
    )
  }

  function option(p: VisualPlan) {
    return (
      <option key={p.number} value={p.id ?? p.number}>
        {p.number} · {p.title} — {p.status} ({doneCount(p)}/{p.checks.length})
      </option>
    )
  }
  return (
    <section className="road-index" aria-label="Phases">
      <div className="road-labels">
        <span>Phases</span>
        <span>Checks</span>
      </div>
      <ol>
        {groups.map(({ parent, children }) => {
          const number = parent.number
          const expanded = !collapsed.includes(number)
          if (!children.length) return <li key={number}>{row(parent)}</li>
          return (
            <li key={number}>
              <div className="phase-parent" data-current-child={activeGroup === number}>
                <button
                  className="phase-toggle"
                  type="button"
                  data-toggle-phase={number}
                  aria-label={
                    (expanded ? 'Collapse' : 'Expand') + ' phase ' + number + ' subphases'
                  }
                  aria-expanded={expanded}
                  aria-controls={'children-' + number}
                  onClick={() =>
                    setCollapsed(
                      expanded ? [...collapsed, number] : collapsed.filter((key) => key !== number),
                    )
                  }
                >
                  <ChevronDown aria-hidden="true" />
                </button>
                {row(parent)}
              </div>
              <ol
                hidden={!expanded}
                id={'children-' + number}
                aria-label={'Phase ' + number + ' subphases'}
              >
                {children.map((p) => (
                  <li key={p.number}>{row(p)}</li>
                ))}
              </ol>
            </li>
          )
        })}
      </ol>
      <label className="road-picker">
        Phase
        <select value={selected} onChange={(event) => select(event.target.value)}>
          {groups.map(({ parent, children }) =>
            children.length ? (
              <optgroup key={parent.number} label={'Phase ' + parent.number + ' · ' + parent.title}>
                {option(parent)}
                {children.map(option)}
              </optgroup>
            ) : (
              option(parent)
            ),
          )}
        </select>
      </label>
    </section>
  )
}

export function Checklist({
  plan,
  toggle,
  disabled,
}: {
  plan: VisualPlan
  toggle?: (index: number) => void
  disabled?: boolean
}) {
  const [filter, setFilter] = useState<Filter>('All')
  const done = doneCount(plan)
  const counts = { All: plan.checks.length, 'To do': plan.checks.length - done, Done: done }
  const items = plan.checks
    .map((item, index) => ({ ...item, index }))
    .filter((item) => filter === 'All' || item.done === (filter === 'Done'))
  return (
    <section className="road-checks" aria-label="Exit checklist">
      <div className="road-checks-head">
        <h3>
          <ListChecks />
          Exit checklist
        </h3>
        <div role="group" aria-label="Filter checks">
          {(['All', 'To do', 'Done'] as const).map((name) => (
            <button
              type="button"
              key={name}
              aria-pressed={name === filter}
              onClick={() => setFilter(name)}
              data-filter={name}
            >
              {name} <span>{counts[name]}</span>
            </button>
          ))}
        </div>
      </div>
      <ul aria-live="polite">
        {items.map(({ text, done, index }) => (
          <li key={index} data-done={done}>
            {toggle ? (
              <input
                type="checkbox"
                className="mt-1 size-4 shrink-0"
                data-game-check
                disabled={disabled}
                aria-label={text}
                checked={done}
                onChange={() => toggle(index)}
              />
            ) : done ? (
              <CircleCheck aria-hidden="true" />
            ) : (
              <Circle aria-hidden="true" />
            )}
            <span>
              <span className="sr-only">{done ? 'Done. ' : 'To do. '}</span>
              <InlineText text={text} />
            </span>
          </li>
        ))}
        {!items.length && (
          <li>
            {!plan.checks.length
              ? 'No checks added yet.'
              : filter === 'Done'
                ? 'No checks completed yet.'
                : 'All checks complete.'}
          </li>
        )}
      </ul>
      <details>
        <summary>
          <span>
            Deliverables <span className="text-muted-foreground">({plan.deliverables.length})</span>
          </span>
          <ChevronDown />
        </summary>
        {!plan.deliverables.length && (
          <p className="mb-4 text-muted-foreground">No deliverables added yet.</p>
        )}
        <ol>
          {plan.deliverables.map((text, index) => (
            <li key={index}>
              <InlineText text={text} />
            </li>
          ))}
        </ol>
      </details>
    </section>
  )
}

export function Banner({ plan }: { plan: VisualPlan }) {
  return (
    <div className="road-banner">
      <Summit />
      <div className="road-eyebrow">
        Phase {plan.number}
        <span data-state={plan.status}>{plan.status}</span>
      </div>
      <h2 id="road-phase-title" aria-live="polite">
        {plan.title}
      </h2>
      <p>
        <InlineText text={plan.goal} />
      </p>
    </div>
  )
}
