import type { WorkSummary } from '../../../../shared/work-sessions'

type Session = Pick<WorkSummary, 'state' | 'role' | 'command' | 'progress'>

// A session can finish independently of task approval. Use the decision from
// this attempt, even if a later review has since changed the task's stage.
export function sessionResult({ state, role, command, progress }: Session) {
  if (state !== 'Finished') return progress
  if (role === 'Owner') return 100
  if (command === 'review-passed') return 'Passed'
  if (command === 'changes-requested') return 'Changes requested'
  return 'No decision'
}
