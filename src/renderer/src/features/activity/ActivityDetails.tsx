import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft, ArrowRight, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { ActivityRecord } from '../../../../shared/activity'
import { eventLabels, sourceLabels } from './feed'
import { ActivityPreviews } from './ActivityPreviews'
import { ReportLinks } from './ReportLinks'
import './linked.css'
import './details.css'

function RecordTime({ value }: { value: string }) {
  return (
    <time dateTime={value} title={value}>
      {new Date(value).toLocaleString()}
    </time>
  )
}

export function ActivityDetails({ record, links }: { record: ActivityRecord; links: boolean }) {
  const { event, receivedAt, employeeName, taskTitle } = record
  const { payload, source } = event
  const observed = source === 'filesystem'
  return (
    <article className="activity-details" data-activity-record={event.eventId}>
      <div className="activity-origin">
        {sourceLabels[source]} · {observed ? 'Observation' : 'Report'}
      </div>
      <h3>{eventLabels[event.type]}</h3>
      <p>{payload.summary}</p>
      <dl>
        <dt>{observed ? 'Observed' : 'Reported'}</dt>
        <dd>
          <RecordTime value={event.timestamp} />
        </dd>
        <dt>Received</dt>
        <dd>
          <RecordTime value={receivedAt} />
        </dd>
        {employeeName && (
          <>
            <dt>Employee</dt>
            <dd>{employeeName}</dd>
          </>
        )}
        {taskTitle && (
          <>
            <dt>Task</dt>
            <dd>{taskTitle}</dd>
          </>
        )}
        {payload.mode && <><dt>Reported activity</dt><dd>{payload.mode}</dd></>}
        {payload.progress !== undefined && (
          <>
            <dt>Progress</dt>
            <dd>{payload.progress}%</dd>
          </>
        )}
        {event.sessionId && (
          <>
            <dt>Session</dt>
            <dd>{event.sessionId}</dd>
          </>
        )}
        {event.runId && (
          <>
            <dt>Run</dt>
            <dd>{event.runId}</dd>
          </>
        )}
        <dt>Event ID</dt>
        <dd>{event.eventId}</dd>
      </dl>
      <ReportLinks record={record} links={links} />
      {payload.files && (
        <section>
          <h4>Files</h4>
          <ul>
            {payload.files.map((path) => (
              <li key={path}>{path}</li>
            ))}
          </ul>
        </section>
      )}
      <ActivityPreviews record={record} />
      <small>
        {observed
          ? 'Studio observed this file change. Authorship is unknown.'
          : 'This report leaves task status and approvals unchanged.'}
      </small>
    </article>
  )
}

export function ActivityDialog({
  records,
  onClose,
  links = true,
}: {
  links?: boolean
  records: ActivityRecord[]
  onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [index, setIndex] = useState(0)
  const current = records[index]!
  useLayoutEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])
  return createPortal(
    <dialog
      className="activity-dialog"
      data-activity-details={current.event.eventId}
      ref={dialog}
      aria-label="Activity details"
      onKeyDown={(e) => {
        e.stopPropagation()
        // Handle Escape once, before Chromium sends a close request to the
        // stack of open dialogs. The underlying submission is still a draft.
        if (e.key === 'Escape') {
          e.preventDefault()
          if (!e.repeat) onClose()
        }
      }}
      onClick={(e) => e.stopPropagation()}
      onCancel={(e) => {
        e.stopPropagation()
        e.preventDefault()
        onClose()
      }}
    >
      <div className="activity-dialog-bar">
        <h2>Activity details</h2>
        <Button size="sm" variant="outline" data-activity-close onClick={onClose}>
          <X aria-hidden="true" /> Close
        </Button>
      </div>
      {records.length > 1 && (
        <div className="activity-stepper">
          <Button
            size="sm"
            variant="outline"
            data-activity-newer
            disabled={!index}
            onClick={() => setIndex(index - 1)}
          >
            <ArrowLeft aria-hidden="true" /> Newer
          </Button>
          <span role="status">
            {index + 1} of {records.length}
          </span>
          <Button
            size="sm"
            variant="outline"
            data-activity-older
            disabled={index + 1 === records.length}
            onClick={() => setIndex(index + 1)}
          >
            Older <ArrowRight aria-hidden="true" />
          </Button>
        </div>
      )}
      <div key={current.sequence} className="activity-detail-scroll" tabIndex={0}>
        <ActivityDetails record={current} links={links} />
      </div>
    </dialog>,
    document.body,
  )
}
