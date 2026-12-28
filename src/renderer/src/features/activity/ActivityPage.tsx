import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import {
  Activity,
  Bell,
  BellOff,
  ChevronLeft,
  ChevronRight,
  ChevronsUp,
  CircleAlert,
  CircleCheck,
  CircleX,
  FileCode,
  FlaskConical,
  PackageCheck,
  PauseCircle,
  Play,
  RefreshCw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { ActivityRecord } from '../../../../shared/activity'
import {
  activityGroups,
  activityPageSize,
  type ActivityGroup,
  type ActivitySearchResult,
} from '../../../../shared/activity-search'
import { useWorkChange } from './useWorkChange'
import { ActivityDialog } from './ActivityDetails'
import { eventLabels, sourceLabels, initials } from './feed'
import { activityFilters, activityQuery, emptyFilters, groupDays, type Filters } from './filters'
import './workspace.css'

const groupNames = {
  all: 'All',
  attention: 'Attention',
  tests: 'Tests',
  blockers: 'Blockers',
  failures: 'Failures',
  deliveries: 'Deliveries',
  files: 'Files',
}
const groupIcons = {
  all: Activity,
  attention: CircleAlert,
  tests: FlaskConical,
  blockers: PauseCircle,
  failures: CircleX,
  deliveries: PackageCheck,
  files: FileCode,
}
const clock = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' })
const fields = [
  ['departmentId', 'departments', 'Department'],
  ['employeeId', 'employees', 'Employee'],
  ['milestoneId', 'milestones', 'Milestone'],
  ['featureId', 'features', 'Feature'],
  ['taskId', 'tasks', 'Task'],
] as const

function Alerts({ id }: { id: string }) {
  const [enabled, setEnabled] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(true)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let live = true
    void window.studio
      .activityAlerts(id)
      .then((value) => {
        if (live) setEnabled(value)
      })
      .catch(() => {
        if (live) setFailed(true)
      })
      .finally(() => {
        if (live) setBusy(false)
      })
    return () => {
      live = false
    }
  }, [id])
  async function toggle() {
    setBusy(true)
    try {
      const value = await window.studio.activityAlerts(id, !enabled)
      if (value === null) throw Error()
      setEnabled(value)
      setFailed(false)
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="outline"
        data-activity-alerts
        aria-pressed={!!enabled}
        disabled={enabled === null || busy}
        onClick={() => void toggle()}
        title="Silent desktop alerts for new blockers, failures and deliveries in this game"
      >
        {enabled ? <Bell /> : <BellOff />}{' '}
        {enabled === null && !busy
          ? 'Alerts unavailable'
          : enabled
            ? 'Desktop alerts on'
            : 'Desktop alerts off'}
      </Button>
      {failed && <small role="alert">Could not update alerts.</small>}
    </>
  )
}

function EventRow({ row, onOpen }: { row: ActivityRecord; onOpen: () => void }) {
  const { event, employeeName, taskTitle, receivedAt } = row
  const { type, payload, source } = event
  const failed = type === 'test.failed' || type === 'work.failed'
  const done = type === 'test.passed' || type === 'work.completed'
  const Icon = failed
    ? CircleX
    : done
      ? CircleCheck
      : type === 'work.blocked'
        ? PauseCircle
        : type === 'delivery.reported'
          ? PackageCheck
          : type.startsWith('file')
            ? FileCode
            : Activity
  const label = employeeName ?? sourceLabels[source]
  const files = payload.files ?? payload.previews
  const subtitle = [
    taskTitle,
    files?.[0],
    files && files.length > 1 ? '+' + (files.length - 1) + ' more' : '',
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <li>
      <button
        type="button"
        data-timeline-event={event.eventId}
        className="activity-row"
        aria-haspopup="dialog"
        onClick={onOpen}
      >
        <time title={new Date(receivedAt).toLocaleString()} dateTime={receivedAt}>
          {clock.format(new Date(receivedAt))}
        </time>
        <span
          className="activity-signal"
          data-tone={
            failed
              ? 'bad'
              : done
                ? 'good'
                : type === 'work.blocked'
                  ? 'wait'
                  : type === 'delivery.reported'
                    ? 'review'
                    : 'plain'
          }
        >
          <Icon size={15} />
          {eventLabels[type]}
        </span>
        <span className="activity-message">
          <strong>{payload.summary}</strong>
          {subtitle && <small title={subtitle}>{subtitle}</small>}
        </span>
        <span className="activity-by" title={label}>
          {employeeName && <span aria-hidden="true">{initials(employeeName)}</span>}
          <span>
            {label}
            {employeeName && <small>{sourceLabels[source]}</small>}
          </span>
        </span>
        <ChevronRight size={16} aria-hidden="true" />
      </button>
    </li>
  )
}

const blank = { departments: [], employees: [], milestones: [], features: [], tasks: [] }
interface Paging {
  anchors: number[]
  asOf?: number
  background?: boolean
}

export function ActivityPage({ id }: { id: string }) {
  const [params, setParams] = useSearchParams()
  const [filters, setFilters] = useState(() => activityFilters(params))
  const [group, setGroup] = useState<ActivityGroup>('all')
  const [advanced, setAdvanced] = useState(() => fields.some(([key]) => !!filters[key]))
  const [result, setResult] = useState<ActivitySearchResult>()
  const [paging, setPaging] = useState<Paging>({ anchors: [] })
  const [busy, setBusy] = useState(true)
  const [fresh, setFresh] = useState(false)
  const [paused, setPaused] = useState(false)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState<ActivityRecord>()
  const timeline = useRef<HTMLElement>(null)
  const returnFocus = useRef<HTMLElement | null>(null)
  const scrollToStart = useRef(false)
  useWorkChange(id, 'activity', () => {
    // Reuse the active search without disabling controls or moving focus.
    setPaging((page) => ({ ...page, background: true }))
  })
  const receive = useEffectEvent((next: ActivitySearchResult) => {
    setError('')
    // Check again at receipt: a dialog or edit may have started during the read.
    const editing = document.activeElement?.matches('.activity-workspace input, .activity-workspace select')
    if (!busy && result && (paused || selected || editing || paging.anchors.length)) {
      setFresh(next.latest > result.asOf)
      return
    }
    setResult(next)
    setFresh(next.latest > next.asOf)
  })
  useEffect(() => {
    let live = true
    async function search() {
      let query
      try {
        query = activityQuery(filters)
      } catch {
        if (live) {
          setError('Choose a valid date range.')
          setBusy(false)
        }
        return
      }
      query.group = group
      const before = paging.anchors.at(-1)
      if (before !== undefined) query.before = before
      if (paging.asOf !== undefined) query.asOf = paging.asOf
      try {
        const reply = await window.studio.activitySearch(id, query)
        if (!live) return
        if (!reply.ok) {
          setError(reply.error)
          return
        }
        receive(reply.result)
      } catch {
        if (live) setError('Could not load activity. Check the game and refresh.')
      } finally {
        if (live) setBusy(false)
      }
    }
    const delay = !paging.background && (filters.text || filters.file) ? 230 : 0
    const timer = setTimeout(() => void search(), delay)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [id, filters, group, paging])
  useEffect(() => {
    if (!busy && !error && scrollToStart.current) {
      scrollToStart.current = false
      timeline.current?.focus({ preventScroll: true })
      timeline.current?.scrollIntoView({ block: 'start' })
    }
  }, [busy, error])
  function load(next: Paging = { anchors: [] }) {
    setBusy(true)
    setError('')
    setPaging(next)
    if (next.asOf === undefined) setFresh(false)
  }
  function change(key: keyof Filters, value: string) {
    load()
    setFilters({ ...filters, [key]: value })
  }
  function clear() {
    if (params.size) setParams({}, { replace: true })
    setFilters(emptyFilters)
    setGroup('all')
    load()
  }
  function step(older: boolean) {
    if (!result) return
    const last = result.records.at(-1)
    if (!last) return
    const anchors = older ? [...paging.anchors, last.sequence] : paging.anchors.slice(0, -1)
    scrollToStart.current = true
    load(anchors.length ? { anchors, asOf: result.asOf } : { anchors })
  }
  const options = result?.options ?? blank
  const filtered = Object.keys(filters).filter(
    (key) => filters[key as keyof Filters] !== emptyFilters[key as keyof Filters],
  )
  const count = result?.counts[group] ?? 0
  const offset = paging.anchors.length * activityPageSize
  const advancedCount = filtered.filter(
    (key) => !['eventId', 'text', 'source'].includes(key),
  ).length
  const canClear = !!filtered.length || group !== 'all'
  return (
    <section className="activity-workspace" data-activity-workspace={id} aria-label="Game activity">
      <div className="activity-head">
        <h1>Activity</h1>
        <div>
          <Alerts id={id} />
          <Button
            size="sm"
            variant="outline"
            data-activity-pause
            aria-pressed={paused}
            aria-label={paused ? 'Resume live activity' : 'Pause live activity'}
            disabled={busy}
            onClick={() => {
              setPaused(!paused)
              if (paused && !paging.anchors.length) load()
            }}
          >
            {paused ? <Play /> : <PauseCircle />} {paused ? 'Resume' : 'Pause'}
          </Button>
          <Button
            size="sm"
            variant="outline"
            aria-label="Refresh activity"
            title="Refresh activity"
            data-activity-refresh
            onClick={() => load()}
          >
            <RefreshCw />
          </Button>
        </div>
      </div>
      <div className="activity-filters">
        <label className="activity-search">
          <Search size={17} />
          <input
            type="search"
            placeholder="Search activity"
            aria-label="Search activity"
            data-activity-search
            maxLength={200}
            value={filters.text}
            onChange={(e) => change('text', e.target.value)}
          />
        </label>
        <select
          aria-label="Activity source"
          value={filters.source}
          onChange={(e) => change('source', e.target.value)}
          data-filter-source
        >
          <option value="all">All sources</option>
          {Object.entries(sourceLabels).map(([key, title]) => (
            <option key={key} value={key}>
              {title}
            </option>
          ))}
        </select>
        <Button
          size="sm"
          variant="outline"
          aria-expanded={advanced}
          data-filter-more
          onClick={() => setAdvanced(!advanced)}
        >
          <SlidersHorizontal /> Filters{advancedCount ? ' · ' + advancedCount : ''}
        </Button>
        {canClear && (
          <Button size="sm" variant="outline" onClick={clear} data-clear-activity>
            <X /> Clear
          </Button>
        )}
      </div>
      {filters.eventId && (
        <p className="activity-scope">
          Showing a linked report. Clear filters to browse the whole game.
        </p>
      )}
      {advanced && (
        <div className="activity-advanced">
          <label>
            From
            <input
              type="date"
              value={filters.start}
              onChange={(e) => change('start', e.target.value)}
              data-filter-from
            />
          </label>
          <label>
            Through
            <input
              type="date"
              value={filters.end}
              onChange={(e) => change('end', e.target.value)}
              data-filter-end
            />
          </label>
          <label>
            File or preview
            <input
              type="search"
              placeholder="Game-relative path"
              maxLength={512}
              value={filters.file}
              onChange={(e) => change('file', e.target.value)}
              data-filter-file
            />
          </label>
          {fields.map(([key, list, title]) => (
            <label key={key}>
              {title}
              <select
                data-activity-choice={key}
                value={filters[key]}
                onChange={(e) => change(key, e.target.value)}
              >
                <option value="">All {list}</option>
                {filters[key] && !options[list].some((o) => o.id === filters[key]) && (
                  <option value={filters[key]}>Linked {title.toLowerCase()}</option>
                )}
                {options[list].map((o) => (
                  <option value={o.id} key={o.id}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <p>Dates use local receipt time. Department follows current membership.</p>
        </div>
      )}
      <div className="activity-groups" aria-label="Activity categories" role="group">
        {activityGroups.map((value) => {
          const Icon = groupIcons[value]
          return (
            <button
              key={value}
              type="button"
              data-activity-group={value}
              aria-pressed={group === value}
              onClick={() => {
                setGroup(value)
                load()
              }}
            >
              <Icon size={15} />
              {groupNames[value]}
              <b>{result?.counts[value] ?? '–'}</b>
            </button>
          )
        })}
      </div>
      {fresh && (
        <button className="activity-fresh" data-new-activity onClick={() => load()}>
          <ChevronsUp size={16} /> New activity · Show latest
        </button>
      )}
      {error && (
        <p className="activity-error" role="alert">
          {error}
        </p>
      )}
      <section
        className="activity-timeline"
        ref={timeline}
        tabIndex={-1}
        aria-busy={busy}
        aria-label="Activity timeline"
      >
        <div className="activity-pagination">
          <span role="status">
            {busy
              ? 'Searching…'
              : error
                ? 'Search unavailable'
                : count === 1
                  ? '1 event'
                  : count
                    ? offset +
                      1 +
                      '–' +
                      (offset + (result?.records.length ?? 0)) +
                      ' of ' +
                      count +
                      ' events'
                    : 'No events'}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={busy || !!error || !offset}
            data-timeline-newer
            onClick={() => step(false)}
          >
            <ChevronLeft />
            Newer
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={busy || !!error || !result?.hasMore}
            data-timeline-older
            onClick={() => step(true)}
          >
            Older
            <ChevronRight />
          </Button>
        </div>
        {!error && !busy && result && !result.records.length && (
          <div className="activity-empty" data-history-empty>
            <Activity size={28} />
            <h2>{canClear ? 'No matching activity' : 'No activity yet'}</h2>
            <p>
              {canClear
                ? 'Check the dates or clear the filters.'
                : 'File changes and reports for this game will appear here.'}
            </p>
          </div>
        )}
        {!error && result && (
          <div inert={busy} className="activity-days">
            {groupDays(result.records).map(([day, records]) => (
              <section key={day}>
                <h2>{day}</h2>
                <ol>
                  {records.map((row) => (
                    <EventRow
                      key={row.sequence}
                      row={row}
                      onOpen={() => {
                        returnFocus.current = document.activeElement as HTMLElement
                        setSelected(row)
                      }}
                    />
                  ))}
                </ol>
              </section>
            ))}
          </div>
        )}
      </section>
      {selected && (
        <ActivityDialog
          key={selected.sequence}
          records={[selected]}
          onClose={() => {
            setSelected(undefined)
            returnFocus.current?.focus({ preventScroll: true })
          }}
        />
      )}
    </section>
  )
}
