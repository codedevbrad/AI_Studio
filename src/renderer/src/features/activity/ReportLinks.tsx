import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { projectURL } from '@/features/projects/common'
import type { ActivityRecord } from '../../../../shared/activity'
import type { ActivityReferences } from '../../../../shared/activity-search'

export function ReportLinks({ record, links }: { record: ActivityRecord; links: boolean }) {
  const { event, featureId, milestoneId } = record
  const { projectId, taskId, employeeId, eventId } = event
  const skills = event.payload.skills
  const base = projectURL(projectId)
  const [names, setNames] = useState<ActivityReferences | null>()
  useEffect(() => {
    if (!taskId && !skills?.length) return
    let live = true
    void window.studio
      .activitySearch(projectId, { eventId })
      .then((reply) => {
        if (live) setNames(reply.ok ? (reply.result.references ?? null) : null)
      })
      .catch(() => {
        if (live) setNames(null)
      })
    return () => {
      live = false
    }
  }, [projectId, taskId, skills, eventId])
  return (
    <>
      {skills && (
        <section data-reported-skills>
          <h4>Reported skills</h4>
          <ul>
            {skills.map((s) => (
              <li title={s.id} key={s.id}>
                {names?.skills.find((item) => item.id === s.id && item.version === s.version)
                  ?.name ?? s.id}{' '}
                · v{s.version}
              </li>
            ))}
          </ul>
        </section>
      )}
      {links && (employeeId || taskId) && (
        <nav className="report-links" aria-label="Related work">
          {employeeId && (
            <Link
              to={base + '/activity?employeeId=' + encodeURIComponent(employeeId)}
              data-report-employee
            >
              Employee activity
            </Link>
          )}
          {names?.task && taskId && (
            <Link data-report-task to={base + '/tasks?task=' + encodeURIComponent(taskId)}>
              Task · {names.task}
            </Link>
          )}
          {names?.feature && featureId && (
            <Link
              data-report-feature
              to={base + '/game-build?tab=features&feature=' + encodeURIComponent(featureId)}
            >
              Feature · {names.feature}
            </Link>
          )}
          {names?.milestone && milestoneId && (
            <Link
              data-report-milestone
              to={base + '/game-build?tab=milestones&milestone=' + encodeURIComponent(milestoneId)}
            >
              Milestone · {names.milestone}
            </Link>
          )}
          {taskId && names === null && (
            <small>
              Current links are unavailable. This report retains its original attribution.
            </small>
          )}
          {taskId && names && !names.task && <small>Historical task · no current link</small>}
        </nav>
      )}
    </>
  )
}
