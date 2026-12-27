import { CircleCheck, ClipboardCheck, Plus, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { BuildChange, Feature, Milestone } from '../../../../shared/game-build'
import { availableCards, milestonePlan, readyForApproval } from '../../../../shared/milestone-plan'
import { DisciplineIcon } from './DisciplineIcon'
import { useTaskProgress } from './TaskProgress'

interface Props {
  milestone: Milestone
  features: Feature[]
  pending: boolean
  run: (change: BuildChange) => Promise<void>
}

export function MilestoneReview({ milestone, features, pending, run }: Props) {
  const stage = milestonePlan.find((m) => m.key === milestone.templateKey)
  const counts = useTaskProgress()?.milestones.get(milestone.id)
  const ready = readyForApproval(milestone, features) && !!counts?.ready
  const remaining = features.filter((f) => f.status !== 'Done').length
  const { id, approvedAt } = milestone
  function reviewStatus() {
    if (!features.length) return 'Add at least one feature to this milestone.'
    if (!counts) return 'Verify task progress before approval.'
    if (!counts.ready)
      return (
        <span className="build-task-warning" data-progress-blocked>
          {counts.completed < counts.total
            ? 'Finish all required tasks before approval.'
            : 'Resolve unmet prerequisites before approval.'}
        </span>
      )
    if (remaining)
      return remaining + (remaining === 1 ? ' feature left' : ' features left') + ' to mark Done.'
    return 'All features done. Review the criteria before approving.'
  }
  return (
    <section className="milestone-review" aria-label="Milestone review">
      <div className="grid gap-1">
        <h3>Completion criteria</h3>
        <p>
          {stage?.criteria ??
            'Complete the agreed features and check them against the milestone goal.'}
        </p>
        <div role="status">
          {approvedAt ? (
            <span className="text-primary">
              Approved <time dateTime={approvedAt}>{new Date(approvedAt).toLocaleString()}</time> ·
              Reopen to edit this milestone or its features.
            </span>
          ) : (
            reviewStatus()
          )}
        </div>
      </div>
      {approvedAt ? (
        <Button
          size="sm"
          variant="outline"
          data-reopen-milestone
          disabled={pending}
          onClick={() => void run({ type: 'reopen', id })}
        >
          <RotateCcw aria-hidden="true" /> Reopen milestone
        </Button>
      ) : (
        <Button
          size="sm"
          variant={ready ? 'default' : 'outline'}
          disabled={pending || !ready}
          data-approve-milestone
          onClick={() => void run({ type: 'approve', id })}
        >
          {ready ? <CircleCheck aria-hidden="true" /> : <ClipboardCheck aria-hidden="true" />}{' '}
          Approve milestone
        </Button>
      )}
    </section>
  )
}

export function Suggestions({ milestone, features, pending, run }: Props) {
  // Include the entire game so a suggestion moved elsewhere is never offered twice.
  const cards = availableCards(milestone, features)
  if (!cards.length) return null
  const add = (key: string | null) => void run({ type: 'suggest', id: milestone.id, key })
  return (
    <section className="milestone-suggestions" data-suggestions aria-label="Suggested features">
      <div className="gb-between">
        <div>
          <h3>Suggested features · {cards.length}</h3>
          <p>Optional. Only features you add count towards completion.</p>
        </div>
        <Button
          size="sm"
          variant="outline"
          data-add-all-suggestions
          disabled={pending}
          onClick={() => add(null)}
        >
          <Plus aria-hidden="true" /> Add all remaining
        </Button>
      </div>
      <ul>
        {cards.map((card) => (
          <li key={card.key}>
            <DisciplineIcon category={card.category} />
            <div className="grid min-w-0 gap-1">
              <strong>{card.title}</strong>
              <span>
                {card.kind} · {card.category}
              </span>
              <p>{card.description}</p>
            </div>
            <Button
              size="sm"
              variant="outline"
              disabled={pending}
              data-add-suggestion={card.key}
              aria-label={'Add ' + card.title}
              onClick={() => add(card.key)}
            >
              <Plus aria-hidden="true" /> Add
            </Button>
          </li>
        ))}
      </ul>
    </section>
  )
}
