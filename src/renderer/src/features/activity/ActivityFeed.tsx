import { RunLinks } from '@/features/operations/RunTimeline'
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Activity, CheckCheck, CodeXml, File, Pause, Play, RefreshCw, Wrench } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { ActivityPage, ActivityRecord } from '../../../../shared/activity'
import type { ProjectView } from '../../../../shared/projects'
import { Link } from 'react-router'
import { projectURL } from '@/features/projects/common'
import { ActivityDialog } from './ActivityDetails'
import { eventLabels, followFeed, groupFeed, initials, sourceLabels, unreadLabel } from './feed'
import './feed.css'

const icons = { filesystem: File, codex: CodeXml, tool: Wrench }
const clock = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' })
const day = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' })

function FeedCard({ record, count }: { record: ActivityRecord; count: number }) {
  const { event, employeeName } = record
  const { source, payload, type } = event
  const Icon = icons[source]
  const when = new Date(event.timestamp)
  const today = when.toDateString() === new Date().toDateString()
  return (
    <>
      <span className="feed-avatar" aria-hidden="true">
        {employeeName ? initials(employeeName) : <Icon size={16} />}
      </span>
      <span className="feed-copy">
        <span className="feed-byline">
          <strong>{employeeName ?? sourceLabels[source]}</strong>
          {count > 1 && <span className="feed-repeat">×{count}</span>}
          <time dateTime={event.timestamp} title={when.toLocaleString()}>
            {(today ? clock : day).format(when)}
          </time>
        </span>
        <span className="feed-type">
          {employeeName && sourceLabels[source] + ' · '}
          {eventLabels[type]}
          {payload.progress !== undefined && ' · ' + payload.progress + '%'}
        </span>
        <span className="feed-summary">
          {source === 'filesystem' ? payload.files?.[0] : payload.summary}
        </span>
      </span>
    </>
  )
}

function navigate(e: KeyboardEvent<HTMLOListElement>) {
  const buttons = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('[data-feed-event]')]
  const index = buttons.findIndex((button) => button === e.target)
  if (index < 0) return
  const keys: Record<string, number> = {
    ArrowDown: Math.min(index + 1, buttons.length - 1),
    ArrowUp: Math.max(index - 1, 0),
    Home: 0,
    End: buttons.length - 1,
  }
  if (!Object.hasOwn(keys, e.key)) return
  e.preventDefault()
  const next = buttons[keys[e.key]!]!
  next.focus({ preventScroll: true })
  next.scrollIntoView({ block: 'nearest' })
}

function FeedList({
  records,
  through,
  open,
}: {
  records: ActivityRecord[]
  through: number
  open: (group: ActivityRecord[]) => void
}) {
  const list = useRef<HTMLOListElement>(null)
  const offset = useRef<{ key: string; distance: number } | null>(null)
  // Keep the first visible item in place on prepend. At the top, follow the
  // newest activity. The oldest record in a group stays stable across saves.
  function anchor() {
    const element = list.current!
    const top = element.getBoundingClientRect().top
    const item = [...element.children].find((child) => child.getBoundingClientRect().bottom > top)
    offset.current =
      item && element.scrollTop > 0
        ? {
            key: item.getAttribute('data-anchor')!,
            distance: item.getBoundingClientRect().top - top,
          }
        : null
  }
  useLayoutEffect(() => {
    const element = list.current!
    const saved = offset.current
    if (!saved) return
    const item = element.querySelector('[data-anchor="' + saved.key + '"]')
    if (item) {
      element.scrollTop +=
        item.getBoundingClientRect().top - element.getBoundingClientRect().top - saved.distance
    } else element.scrollTop = 0
  }, [records])
  return (
    <ol
      className="feed-list"
      ref={list}
      data-feed-list
      aria-label="Recent activity"
      onKeyDown={navigate}
      onScroll={anchor}
    >
      {groupFeed(records).map((group, index) => {
        const record = group[0]!
        const key = group.at(-1)!.sequence
        const unread = record.sequence > through
        return (
          <li key={key} data-anchor={key}>
            <button
              type="button"
              tabIndex={index === 0 ? 0 : -1}
              data-feed-event={record.event.eventId}
              data-feed-count={group.length}
              data-unread={unread}
              data-source={record.event.source}
              data-kind={record.event.type}
              aria-haspopup="dialog"
              onClick={() => open(group)}
            >
              {unread && <span className="sr-only">Unread</span>}
              <FeedCard record={record} count={group.length} />
            </button>
          </li>
        )
      })}
    </ol>
  )
}

export function ActivityFeed({ project }: { project: ProjectView }) {
  const { id } = project
  const [page, setPage] = useState<ActivityPage>()
  const [through, setThrough] = useState(0)
  const [paused, setPaused] = useState(false)
  const [refresh, setRefresh] = useState(0)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [selection, setSelection] = useState<ActivityRecord[]>()
  const records = page?.records ?? []
  const newest = records[0]?.sequence ?? 0
  const frozen = paused || !!selection

  useEffect(() => {
    if (frozen) return
    return followFeed(
      id,
      window.studio,
      (next, read) => {
        setThrough((previous) => Math.max(previous, read))
        setPage(next)
        setError('')
      },
      () => setError('Could not refresh the feed. Try again.'),
    )
  }, [id, frozen, refresh])

  async function markRead() {
    setSaving(true)
    try {
      const marked = await window.studio.activityRead(id, newest)
      if (marked === null) throw Error()
      setThrough((previous) => Math.max(previous, marked))
      setError('')
    } catch {
      setError('Could not save your reading position.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="studio-activity" data-activity-feed={id}>
      <div className="feed-tools">
        <span data-feed-unread>{page ? unreadLabel(records, through) : '—'}</span>
        <Button
          variant="outline"
          size="sm"
          data-feed-mark-read
          aria-label="Mark feed as read"
          title="Mark all as read through the newest displayed event"
          disabled={newest <= through || saving}
          onClick={() => void markRead()}
        >
          <CheckCheck aria-hidden="true" />
        </Button>
        <Button
          variant="outline"
          size="sm"
          data-feed-pause
          aria-pressed={paused}
          aria-label={paused ? 'Resume feed' : 'Pause feed'}
          disabled={!page}
          title={paused ? 'Resume and catch up' : 'Pause feed updates'}
          onClick={() => setPaused(!paused)}
        >
          {paused ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
          <span>{paused ? 'Resume' : 'Pause'}</span>
        </Button>
        <Button
          variant="outline"
          size="sm"
          data-feed-refresh
          aria-label="Refresh feed"
          title="Refresh feed"
          disabled={paused}
          onClick={() => setRefresh((value) => value + 1)}
        >
          <RefreshCw aria-hidden="true" />
        </Button>
      </div>
      <RunLinks feed frozen={frozen} />
      {paused && (
        <p role="status" className="feed-notice">
          Paused · Resume to catch up.
        </p>
      )}
      {error && (
        <p role="alert" className="feed-notice" data-feed-error>
          {error}
        </p>
      )}
      {!page && !error && (
        <div className="empty" role="status">
          Reading activity…
        </div>
      )}
      {page && !records.length && (
        <div className="empty" data-feed-empty>
          <Activity className="mb-3 size-8 text-muted-foreground" />
          <strong>No reports or file changes yet</strong>
          <p>
            {!project.root
              ? 'Link a workspace to see activity here.'
              : project.kind === 'import'
                ? 'File changes in this game will appear here.'
                : 'Reports and file changes will appear here.'}
          </p>
        </div>
      )}
      {!!records.length && <FeedList records={records} through={through} open={setSelection} />}
      <Link to={projectURL(id) + '/activity'} className="feed-to-history" data-feed-history>
        All activity <span aria-hidden="true">→</span>
      </Link>
      {selection && <ActivityDialog records={selection} onClose={() => setSelection(undefined)} />}
    </div>
  )
}
