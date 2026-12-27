import { useMemo, useState } from 'react'
import { UserRoundMinus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { effectiveSkills, type SkillSnapshot } from '../../../../shared/skills'
import type { TeamSnapshot } from '../../../../shared/team'
import {
  capacityWarnings,
  recommendOwners,
  suggestReviewer,
} from '../../../../shared/task-matching'
import type { AssignmentProps } from './AssignmentEditor'
import { TaskDialog, taskNumber } from './TaskDialog'
import { TaskSkills } from './TaskSkills'

type Props = AssignmentProps & { team: TeamSnapshot; skills: SkillSnapshot }

function Warnings({ messages }: { messages: string[] }) {
  return messages.length ? (
    <p data-assignment-warning className="text-sm text-amber-200">
      {messages.join(' · ')}
    </p>
  ) : null
}

export function AssignmentPlan({ snapshot, task, team, skills, save, onClose }: Props) {
  const previous = task.assignment
  const [filter, setFilter] = useState('')
  const [ownerChoice, setOwnerChoice] = useState(previous?.ownerId ?? '')
  const [reviewerChoice, setReviewerChoice] = useState<string | null>(previous?.reviewerId ?? null)
  const [skillIds, setSkillIds] = useState(previous?.skillIds ?? [])
  const [instructions, setInstructions] = useState(previous?.instructions ?? '')
  const [reason, setReason] = useState('')
  const [unassign, setUnassign] = useState(false)

  const roster = useMemo(() => {
    const employees = new Map(team.employees.filter((e) => !e.archived).map((e) => [e.id, e]))
    const active = team.members.filter((m) => employees.has(m.employeeId))
    const roles = new Map(active.map((m) => [m.employeeId, m.role]))
    const names = new Map(active.map((m) => [m.employeeId, employees.get(m.employeeId)!.name]))
    const library = new Map<string, string>()
    const workflows = new Map(
      active.map((member) => {
        const available = effectiveSkills(skills, member.employeeId)
        if (member.departmentId) {
          for (const { skill, version } of available) library.set(skill.id, version.name)
        }
        return [member.employeeId, available] as const
      }),
    )
    return {
      active,
      roles,
      names,
      workflows,
      library: [...library].sort((a, b) => a[1].localeCompare(b[1])),
    }
  }, [team, skills])
  const matches = useMemo(
    () =>
      recommendOwners(task, snapshot.tasks, team, skills, filter ? [filter] : []).filter(
        (row) =>
          !filter || roster.workflows.get(row.employeeId)?.some(({ skill }) => skill.id === filter),
      ),
    [task, snapshot, team, skills, filter, roster],
  )
  const top = matches[0]
  const owner = ownerChoice ? matches.find((m) => m.employeeId === ownerChoice) : top
  const ownerId = owner?.employeeId ?? ''
  const department = team.departments.find((d) => d.id === owner?.departmentId)
  const reviewers = roster.active.filter((m) => m.employeeId !== ownerId)
  const suggestion = suggestReviewer(ownerId, team)
  const reviewer = reviewers.find((m) => m.employeeId === (reviewerChoice ?? suggestion))
  const available = roster.workflows.get(ownerId) ?? []
  const unavailable = skillIds.some((id) => !available.some(({ skill }) => skill.id === id))
  const identity = skills.identities.find((i) => i.employeeId === ownerId)

  function chooseOwner(id: string) {
    setOwnerChoice(id)
    setReviewerChoice(null)
    setSkillIds([])
  }
  async function submit() {
    if (!unassign && (!owner || !reviewer || unavailable))
      return 'Review the selected employees and skills.'
    return save({
      type: 'assign',
      id: task.id,
      value:
        !unassign && owner && reviewer
          ? {
              ownerId,
              departmentId: owner.departmentId,
              reviewerId: reviewer.employeeId,
              skillIds,
              instructions: instructions.trim(),
            }
          : null,
      teamRevision: team.revision,
      skillRevision: skills.revision,
      reason: reason.trim(),
    })
  }
  return (
    <TaskDialog
      assignment
      context={taskNumber(task.number) + ' · ' + task.category}
      title={task.title}
      submit={unassign ? 'Return to planning' : previous ? 'Save assignment' : 'Assign task'}
      disabled={
        (!!previous && !reason.trim()) || (!unassign && (!owner || !reviewer || unavailable))
      }
      onClose={onClose}
      onSubmit={submit}
    >
      <small>Planning only. Saving an assignment uses no tokens and starts no agent.</small>
      {previous && (
        <div className="gb-between">
          <p>
            Current owner · {previous.ownerName} / Reviewer · {previous.reviewerName}
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            data-unassign-task
            aria-pressed={unassign}
            onClick={() => setUnassign(!unassign)}
          >
            <UserRoundMinus aria-hidden="true" /> {unassign ? 'Keep assigned' : 'Unassign'}
          </Button>
        </div>
      )}
      {unassign ? (
        <p>
          The task will return to Planning. This clears its owner, reviewer, selected skills and
          task instructions. The assignment history stays available.
        </p>
      ) : (
        <>
          <label>
            Find owners by skill (optional)
            <select
              id="task-skill-filter"
              data-initial-focus
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value)
                chooseOwner('')
              }}
            >
              <option value="">All eligible owners</option>
              {roster.library.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
            <small>Changing the filter or owner resets the reviewer and skill selections.</small>
          </label>
          {!top && (
            <p role="status">Add an active employee to a project department to assign work.</p>
          )}
          {top && (
            <div className="task-match" data-owner-match>
              <strong>Suggested owner · {roster.names.get(top.employeeId)}</strong>
              <p>{top.reasons.join(' · ')}</p>
              <Warnings messages={top.warnings} />
            </div>
          )}
          <label>
            Owner
            <select
              id="task-owner"
              required
              value={ownerId}
              onChange={(e) => chooseOwner(e.target.value)}
            >
              {!owner && <option value="">Select an owner</option>}
              {matches.map((m) => (
                <option key={m.employeeId} value={m.employeeId}>
                  {roster.names.get(m.employeeId)} · {roster.roles.get(m.employeeId)} · {m.assigned}{' '}
                  assigned
                </option>
              ))}
            </select>
          </label>
          {owner && (
            <div className="grid gap-1">
              <small>
                {department?.name} · {owner.assigned} other assignments · {owner.reviewing} reviews
                {owner.effortMinutes > 0 &&
                  ' · ' + owner.effortMinutes.toLocaleString() + ' min of estimated work'}
              </small>
              {owner !== top && (
                <>
                  <small>{owner.reasons.join(' · ')}</small>
                  <Warnings messages={owner.warnings} />
                </>
              )}
            </div>
          )}
          <label>
            Reviewer
            <select
              id="task-reviewer"
              required
              disabled={!owner}
              value={reviewer?.employeeId ?? ''}
              onChange={(e) => setReviewerChoice(e.target.value)}
            >
              <option value="">Choose another team member</option>
              {reviewers.map((m) => (
                <option key={m.employeeId} value={m.employeeId}>
                  {roster.names.get(m.employeeId)} · {m.role}
                  {suggestion === m.employeeId && ' · Suggested lead'}
                </option>
              ))}
            </select>
            {!reviewers.length && <small>A second active team member is required.</small>}
          </label>
          {reviewer && <Warnings messages={capacityWarnings(reviewer)} />}
          {owner && (
            <TaskSkills
              available={available}
              selected={skillIds}
              onChange={setSkillIds}
              identity={identity}
              previous={previous?.skills ?? []}
            />
          )}
          <label>
            Task instructions (optional)
            <textarea
              rows={3}
              maxLength={4000}
              id="task-instructions"
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
            />
            <small>Applies only to this task. Employee and game guidance stay unchanged.</small>
          </label>
        </>
      )}
      <label>
        {previous ? 'Reason for change (required)' : 'Reason for assignment (optional)'}
        <input
          type="text"
          id="assignment-reason"
          maxLength={500}
          value={reason}
          required={!!previous}
          onChange={(e) => setReason(e.target.value)}
        />
      </label>
    </TaskDialog>
  )
}
