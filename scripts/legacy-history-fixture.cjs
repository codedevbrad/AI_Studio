const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')

// Only the restart launcher calls this, between Electron processes, on its own
// disposable database. Model the records left by v23 without running an adapter.
module.exports = function legacyHistory(db, { expected, submitted: first }) {
  const { projectId, tasks, history } = expected
  const fourth = tasks[3]
  const submission = history.find((e) => e.taskId === first.id && e.review?.kind === 'Submitted')
  const at = submission.at
  const revision = 'a'.repeat(64)
  function attempt(task, state, time) {
    const { ownerId, reviewerId, departmentId, ownerName, reviewerName } = task.assignment
    const id = randomUUID()
    const scope = {
      projectId, taskId: task.id, employeeId: ownerId, reviewerId, departmentId,
      owner: ownerName, reviewer: reviewerName, lead: null, leadId: null,
      title: task.title, number: task.number, revision,
      brief: 'Private historical brief', inputs: [], outputs: [], tools: [],
      scope: 'read-only', minutes: 5,
    }
    db.prepare(`INSERT INTO agent_runs
      (id,project_id,task_id,employee_id,snapshot,state,created,updated,approved,started,session_id,turn_id)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      id, projectId, task.id, ownerId, JSON.stringify(scope), state,
      time, time, time, time, 'test-' + randomUUID(), 'step-' + randomUUID(),
    )
    const event = db.prepare('INSERT INTO run_events(run_id,sequence,at,state,message) VALUES(?,?,?,?,?)')
    const states = ['proposed', 'queued', 'running', state]
    states.forEach((s, i) => event.run(id, i + 1, time, s, 'Fixture rehearsal ' + s))
    db.prepare('INSERT INTO run_workspaces(run_id,manifest) VALUES(?,?)').run(
      id, JSON.stringify({ projectId, runId: id, scope: scope.scope, rootId: null, stageId: null, files: [] }),
    )
    return id
  }

  db.exec('BEGIN IMMEDIATE')
  const delivered = attempt(first, 'delivered', at)
  const interrupted = attempt(fourth, 'interrupted', fourth.updatedAt)
  const evidence = {
    at,
    partial: false,
    artifacts: [],
    conflicts: [],
    checks: ['Approved local session and resource ownership', 'No game files in scope'],
    missing: ['Live provider execution', 'Unreal playtest', 'External tool execution, including Blender'],
  }
  db.prepare('INSERT INTO run_deliveries(run_id,evidence) VALUES(?,?)').run(delivered, JSON.stringify(evidence))

  const { ownerId, reviewerId, ownerName, reviewerName } = first.assignment
  const reviewId = randomUUID()
  const result = 'Offline fixture. Compare dusk contrast. <b>Plain text only'
  db.prepare(`INSERT INTO live_reviews
    (id,project_id,task_id,employee_id,reviewer_id,revision,title,number,owner,reviewer,model,effort,
     minutes,state,started,updated,thread_id,turn_id,message,result)
    VALUES(?,?,?,?,?,?,?,?,?,?,'gpt-5.4','medium',5,'completed',?,?,?,?,'Fixture review',?)`).run(
    reviewId, projectId, first.id, ownerId, reviewerId, revision, first.title, first.number,
    ownerName, reviewerName, at, at, randomUUID(), randomUUID(), result,
  )

  const report = {
    schemaVersion: 1,
    eventId: randomUUID(),
    projectId,
    taskId: first.id,
    employeeId: ownerId,
    source: 'tool',
    timestamp: at,
    type: 'delivery.reported',
    payload: { summary: 'Fixture palette comparison for review.' },
  }
  db.prepare(`INSERT INTO activity_events
    (project_id,event_id,received_at,event,employee_name,task_title,feature_id,milestone_id)
    SELECT project_id,?,?,?,?,?,id,milestone_id FROM build_features WHERE project_id=? AND id=?`).run(
    report.eventId, at, JSON.stringify(report), ownerName, first.title, projectId, first.featureId,
  )
  submission.review.rehearsalRunId = delivered
  submission.review.reportIds = [report.eventId]
  const linked = db.prepare(`UPDATE task_history SET review=? WHERE id=(
    SELECT id FROM task_history WHERE project_id=? AND task_id=? AND json_extract(review,'$.kind')='Submitted'
    ORDER BY id DESC LIMIT 1)`).run(JSON.stringify(submission.review), projectId, first.id)
  assert.equal(linked.changes, 1)
  db.exec('COMMIT')
  return { expected, delivered, interrupted, evidence, reviewId, result, report }
}
