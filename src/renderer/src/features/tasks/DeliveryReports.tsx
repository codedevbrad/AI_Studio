import { useEffect, useState } from 'react'
import { useParams } from 'react-router'
import { Paperclip } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ActivityDialog } from '@/features/activity/ActivityDetails'
import { eventLabels, sourceLabels } from '@/features/activity/feed'
import type { ActivityRecord } from '../../../../shared/activity'
import { maxDeliveryReports } from '../../../../shared/tasks'
import './delivery-reports.css'

interface Range {
  before: number[]
  asOf?: number
}
interface Page {
  records: ActivityRecord[]
  hasMore: boolean
  asOf: number
}

export function DeliveryReports({
  taskId,
  selected,
  change,
}: {
  taskId: string
  selected: string[]
  change: (ids: string[]) => void
}) {
  const { projectId } = useParams()
  const [range, setRange] = useState<Range>({ before: [] })
  const [page, setPage] = useState<Page | null>()
  const [open, setOpen] = useState<ActivityRecord>()
  useEffect(() => {
    if (!projectId) return
    let active = true
    const before = range.before.at(-1)
    void window.studio
      .activitySearch(projectId, {
        taskId,
        ...(before !== undefined ? { before } : {}),
        ...(range.asOf !== undefined ? { asOf: range.asOf } : {}),
      })
      .then((reply) => {
        if (active) setPage(reply.ok ? reply.result : null)
      })
      .catch(() => {
        if (active) setPage(null)
      })
    return () => {
      active = false
    }
  }, [projectId, taskId, range])

  function request(before: number[], asOf?: number) {
    setPage(undefined)
    setRange(asOf === undefined ? { before } : { before, asOf })
  }

  const records = page?.records.filter(
    ({ event }) =>
      event.projectId === projectId && event.taskId === taskId && event.source !== 'filesystem',
  )
  const last = page?.records.at(-1)
  return (
    <fieldset className="delivery-picker" data-delivery-picker>
      <legend>Attach reports (optional)</legend>
      <div className="flex flex-wrap items-center gap-2">
        <small role="status" className="mr-auto">
          {selected.length} of {maxDeliveryReports} selected · Only reports for this task
        </small>
        {!!selected.length && (
          <Button type="button" size="sm" variant="outline" onClick={() => change([])}>
            Clear
          </Button>
        )}
        <Button type="button" size="sm" variant="outline" onClick={() => request([])}>
          Refresh
        </Button>
      </div>
      {page === undefined ? (
        <small role="status">Loading reports…</small>
      ) : page === null ? (
        <small role="alert">Could not load reports. Refresh to try again.</small>
      ) : !records?.length ? (
        <small>No reports linked to this task yet.</small>
      ) : (
        <ul className="delivery-options">
          {records.map((record) => {
            const { event, employeeName, receivedAt } = record
            const id = event.eventId
            const checked = selected.includes(id)
            return (
              <li key={id}>
                <label>
                  <input
                    type="checkbox"
                    data-attach-report={id}
                    checked={checked}
                    disabled={!checked && selected.length >= maxDeliveryReports}
                    onChange={() =>
                      change(checked ? selected.filter((other) => other !== id) : [...selected, id])
                    }
                  />
                  <span>
                    {event.payload.summary}
                    <small>
                      {eventLabels[event.type]} · {employeeName ?? sourceLabels[event.source]} ·{' '}
                      <time dateTime={receivedAt}>{new Date(receivedAt).toLocaleString()}</time>
                      {event.payload.previews && ' · Previews ' + event.payload.previews.length}
                    </small>
                  </span>
                </label>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  data-inspect-report={id}
                  aria-label={'View report · ' + event.payload.summary}
                  onClick={() => setOpen(record)}
                >
                  View
                </Button>
              </li>
            )
          })}
        </ul>
      )}
      {(range.before.length > 0 || page?.hasMore) && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!range.before.length || !page}
            onClick={() => request(range.before.slice(0, -1), page?.asOf)}
          >
            Newer
          </Button>
          <small>Page {range.before.length + 1}</small>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!page?.hasMore || !last}
            onClick={() => last && request([...range.before, last.sequence], page?.asOf)}
          >
            Older
          </Button>
        </div>
      )}
      {open && open.event.projectId === projectId && open.event.taskId === taskId && (
        <ActivityDialog links={false} records={[open]} onClose={() => setOpen(undefined)} />
      )}
    </fieldset>
  )
}

// Look up a historical report by its immutable ID, independently of the
// current feed page, task owner and any later delivery on the same task.
export function DeliveryLinks({
  taskId,
  ids,
  links = true,
}: {
  taskId: string
  ids: string[]
  links?: boolean
}) {
  const { projectId } = useParams()
  const [link, setLink] = useState<{ eventId: string }>()
  const [record, setRecord] = useState<ActivityRecord | null>()
  useEffect(() => {
    if (!projectId || !link) return
    let active = true
    void window.studio
      .activitySearch(projectId, { taskId, eventId: link.eventId })
      .then((reply) => {
        if (!active) return
        const found =
          reply.ok &&
          reply.result.records.find(
            ({ event }) =>
              event.projectId === projectId &&
              event.taskId === taskId &&
              event.eventId === link.eventId &&
              event.source !== 'filesystem',
          )
        setRecord(found || null)
      })
      .catch(() => {
        if (active) setRecord(null)
      })
    return () => {
      active = false
    }
  }, [projectId, taskId, link])

  function select(id?: string) {
    setLink(id ? { eventId: id } : undefined)
    setRecord(undefined)
  }
  return (
    <ul className="delivery-links" aria-label="Attached reports">
      {ids.map((id, index) => (
        <li key={id}>
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-delivery-report={id}
            onClick={() => select(id)}
          >
            <Paperclip aria-hidden="true" /> Report {index + 1}
          </Button>
        </li>
      ))}
      {link && !record && (
        <li role="status">
          {record === null ? 'The report is unavailable.' : 'Loading report…'}
          <Button type="button" size="sm" variant="outline" onClick={() => select()}>
            Dismiss
          </Button>
        </li>
      )}
      {record && record.event.projectId === projectId && record.event.taskId === taskId && (
        <ActivityDialog links={links} records={[record]} onClose={() => select()} />
      )}
    </ul>
  )
}
