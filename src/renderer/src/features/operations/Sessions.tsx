import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Activity, ArrowRight, CircleCheck, Inbox, ListFilter, RefreshCw, Search, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { projectURL } from '@/features/projects/common'
import { useLibrary } from '@/features/projects/store'
import type { Employee } from '../../../../shared/team'
import type { WorkDetail, WorkFilter, WorkReply } from '../../../../shared/work-sessions'
import { SessionRow } from './SessionRow'

const filters = [
  ['all', 'All', ListFilter],
  ['open', 'Open', Activity],
  ['attention', 'Attention', TriangleAlert],
  ['closed', 'Closed', CircleCheck],
] as const

type Query = { filter: WorkFilter; search: string; offset: number }
type List = Extract<WorkReply, { type: 'list' }>
type Page = { query: Query; list: List | null }
const first: Query = { filter: 'all', search: '', offset: 0 }

// A direct link from a task may refer to a session beyond the first 25.
function useLinkedSession(game: string, id: string | null, page: List | undefined | null) {
  const [lookup, setLookup] = useState<{ id: string; page: List; item: WorkDetail | null }>()
  useEffect(() => {
    if (!id || !page) return
    let active = true
    async function read(target: string) {
      const result = await window.studio.workSessions(game, { type: 'detail', sessionId: target })
        .catch(() => null)
      const valid = result?.ok && result.type === 'detail' && result.projectId === game &&
        result.session.projectId === game && result.session.id === target
      if (active && page) setLookup({ id: target, page, item: valid ? result : null })
    }
    void read(id)
    return () => { active = false }
  }, [game, id, page])
  return lookup?.id === id && lookup.page === page ? lookup.item : undefined
}

function useRoster(game: string) {
  const [roster, setRoster] = useState<Map<string, Employee> | null>()
  useEffect(() => {
    let active = true
    async function read() {
      const reply = await window.studio.team(game, { type: 'read' }).catch(() => null)
      if (!active) return
      if (!reply?.ok) {
        setRoster(null)
        return
      }
      const ids = new Set(reply.team.members.map(m => m.employeeId))
      setRoster(new Map(reply.team.employees.filter(e => !e.archived && ids.has(e.id)).map(e => [e.id, e])))
    }
    void read()
    return () => { active = false }
  }, [game])
  return roster
}

export function Sessions({ game }: { game: string }) {
  const [params, navigate] = useSearchParams()
  const selected = params.get('session')
  const [query, setQuery] = useState(first)
  const [page, setPage] = useState<Page>()
  const [notice, setNotice] = useState('')
  const { filter, search, offset } = query
  const roster = useRoster(game)
  const linked = useLibrary(state => state.activeId === game &&
    state.projects.some(p => p.id === game && p.root && p.status !== 'Disconnected'))

  useEffect(() => {
    let active = true
    async function read() {
      const result = await window.studio.workSessions(game, {
        type: 'list', filter, search: search.trim(), offset,
      }).catch(() => null)
      if (!active) return
      const valid = result?.ok && result.type === 'list' && result.projectId === game &&
        result.sessions.every(s => s.projectId === game)
      setPage({ query, list: valid ? result : null })
    }
    const timer = window.setTimeout(() => void read(), search ? 180 : 0)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [game, query, filter, search, offset])

  const list = page?.query === query ? page.list : undefined
  const lookup = selected && list && !list.sessions.some(s => s.id === selected) ? selected : null
  const extra = useLinkedSession(game, lookup, list)
  const rows = extra && list ? [extra.session, ...list.sessions] : list?.sessions
  const filtered = filter !== 'all' || !!search.trim()
  function browse(next: Query) {
    setNotice('')
    setQuery(next)
    if (selected) navigate({}, { replace: true })
  }
  function updated(message: string) {
    setNotice(message)
    setQuery({ ...first })
  }
  return (
    <>
      <div className="ops-toolbar">
        <div className="ops-filters" role="group" aria-label="Filter sessions">
          {filters.map(([key, label, Icon]) => (
            <button
              type="button" key={key} data-op-filter={key} aria-pressed={filter === key}
              onClick={() => browse({ ...query, filter: key, offset: 0 })}
            >
              <Icon size={15} aria-hidden="true" /> {label}
              <span>{list?.counts[key] ?? '–'}</span>
            </button>
          ))}
        </div>
        <label className="ops-search">
          <Search size={16} aria-hidden="true" />
          <input
            type="search" value={search} maxLength={120} data-op-search
            aria-label="Search sessions" placeholder="Task, employee or feature"
            onChange={e => browse({ ...query, search: e.target.value, offset: 0 })}
          />
        </label>
        <Button
          size="sm" variant="outline" data-op-refresh
          onClick={() => { setNotice(''); setQuery({ ...query }) }}
        >
          <RefreshCw aria-hidden="true" /> Refresh
        </Button>
      </div>
      {notice && <p className="ops-notice" role="status">{notice}</p>}
      {list === undefined || (lookup && extra === undefined) ? (
        <p role="status">Reading sessions…</p>
      ) : list === null ? (
        <p role="alert" className="op-alert">Could not read sessions. Refresh to try again.</p>
      ) : (
        <>
          {lookup && !extra && (
            <p role="alert" className="op-alert">This session is unavailable in the selected game.</p>
          )}
          {rows?.length ? (
            <ul className="panel ops-sessions" aria-label="Work sessions">
              {rows.map(row => (
                <SessionRow
                  key={row.id} row={row} open={selected === row.id} linked={linked}
                  initial={extra?.session.id === row.id ? extra : undefined}
                  employee={roster?.get(row.employeeId)}
                  onToggle={() => {
                    setNotice('')
                    navigate(selected === row.id ? {} : { session: row.id }, { replace: true })
                  }}
                  onUpdated={updated}
                />
              ))}
            </ul>
          ) : (
            <div className="panel op-empty" data-op-empty>
              <Inbox size={32} aria-hidden="true" />
              <h2>{filtered ? 'No matching sessions' : 'No work sessions yet'}</h2>
              <p>{filtered ? 'Try a different name, task or status.' :
                'Sessions appear here when work is recorded for an assigned task.'}</p>
              {filtered ? (
                <Button variant="outline" size="sm" onClick={() => browse(first)}>Clear filters</Button>
              ) : (
                <Button variant="outline" size="sm" asChild>
                  <Link to={projectURL(game) + '/tasks'}>Open Tasks <ArrowRight /></Link>
                </Button>
              )}
            </div>
          )}
          {(offset > 0 || list.more) && (
            <div className="op-controls justify-end">
              <span className="mr-auto">{list.counts[filter]} matching sessions</span>
              <Button variant="outline" size="sm" disabled={!offset}
                onClick={() => browse({ ...query, offset: Math.max(0, offset - 25) })}>Previous</Button>
              <Button variant="outline" size="sm" disabled={!list.more}
                data-op-more onClick={() => browse({ ...query, offset: offset + list.sessions.length })}>Next</Button>
            </div>
          )}
        </>
      )}
    </>
  )
}
