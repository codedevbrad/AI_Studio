import { useEffect, useRef, useState } from 'react'
import { Database, Folder, Images, Monitor, Palette } from 'lucide-react'
import { Appearance } from '@/app/Appearance'
import { useSelection } from '@/app/selection'
import { Frame } from '@/app/Frame'
import { Link } from 'react-router'
import { BookOpen, Check, RotateCcw, ShieldCheck, SlidersHorizontal, Users } from 'lucide-react'
import { usePreferences } from '@/app/preferences'
import { routes } from '@/app/routes'
import { Button } from '@/components/ui/button'
import { projectURL } from '@/features/projects/common'
import { useLibrary } from '@/features/projects/store'
import { defaults } from '../../../../shared/integration'
import type { WorkFilter } from '../../../../shared/work-sessions'
import { Integration } from './Integration'
import { Runtime } from './Runtime'
import { LibraryStorage } from '../inspiration/LibraryStorage'
import { Storage } from './Storage'

const savingState = {
  loading: 'Loading preferences…',
  saving: 'Saving preferences…',
  saved: 'Preferences saved',
  error: 'Preferences unavailable. Changes may be lost on restart.',
}

const views: Record<WorkFilter, string> = {
  all: 'All sessions', open: 'Open', attention: 'Attention', closed: 'Closed',
}

function Preferences() {
  const prefs = usePreferences()
  return (
    <section className="panel px-5 py-4">
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <SlidersHorizontal size={18} className="text-primary" /> Workflow
      </h2>
      <fieldset disabled={prefs.persistence === 'loading'} className="mt-2 divide-y text-sm">
        <legend className="sr-only">Workspace layout</legend>
        {(
          [
            ['workers', 'Show active workers'],
            ['feed', 'Show studio feed'],
            ['checklist', 'Show playtest checklist'],
            ['motion', 'Reduce motion'],
          ] as const
        ).map(([key, label]) => (
          <label key={key} className="flex cursor-pointer items-center justify-between gap-3 py-2.5">
            {label}
            <input
              data-pref={key}
              type="checkbox"
              checked={prefs[key]}
              onChange={(event) => prefs.update({ [key]: event.target.checked })}
            />
          </label>
        ))}
      </fieldset>
      <fieldset disabled={prefs.persistence === 'loading'} className="border-y text-sm">
        <legend className="sr-only">Task and session defaults</legend>
        <label className="flex cursor-pointer items-center justify-between gap-3 border-b py-2.5">
          Expand work sessions on task pages
          <input
            data-pref="expandWork"
            type="checkbox"
            checked={prefs.expandWork}
            onChange={(event) => prefs.update({ expandWork: event.target.checked })}
          />
        </label>
        <label className="flex flex-wrap items-center justify-between gap-2 py-2.5">
          Default Operations view
          <select
            data-pref="operationsFilter"
            className="rounded-md border bg-background px-2 py-1.5 focus-visible:outline-2 focus-visible:outline-primary"
            value={prefs.operationsFilter}
            onChange={(event) => prefs.update({ operationsFilter: event.target.value as WorkFilter })}
          >
            {Object.entries(views).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
      </fieldset>
      <div className="flex gap-2 pt-3 text-sm">
        <ShieldCheck className="mt-0.5 shrink-0 text-primary" size={17} />
        <div>
          <h3 className="font-semibold">Human approval required</h3>
          <p className="mt-0.5 text-muted-foreground">
            After independent review, you decide whether to approve the task.
          </p>
        </div>
      </div>
    </section>
  )
}

function Employees({ game }: { game: string | null }) {
  const team = game && projectURL(game) + '/team'
  return (
    <section className="panel px-5 py-4">
      <h2 className="text-lg font-semibold">Employees and skills</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {team ? 'Manage roles, employee guidance and skill assignments for the open game.' :
          'Open a game to manage its team and skill assignments.'}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {team ? (
          <>
            <Button size="sm" variant="outline" asChild>
              <Link to={team} data-settings-team><Users /> Project team</Link>
            </Button>
            <Button size="sm" variant="outline" asChild>
              <Link to={team + '?tab=skills'} data-settings-skills><BookOpen /> Skills Library</Link>
            </Button>
          </>
        ) : (
          <Button size="sm" variant="outline" asChild>
            <Link to={routes.projects}>Open Projects</Link>
          </Button>
        )}
      </div>
    </section>
  )
}

export function Settings() {
  const { persistence, update, base, accent } = usePreferences()
  const game = useLibrary((state) => state.activeId)
  const content = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState('appearance')
  const sections = [
    ['appearance', 'Appearance', Palette, <Appearance />],
    ['workflow', 'Workflow', SlidersHorizontal, <Preferences />],
    ['local', 'Local interface', Database, <Integration key={game} projectId={game} />],
    ['storage', 'Project storage', Folder, <Storage />],
    ['inspiration', 'Inspiration storage', Images, <LibraryStorage />],
    ['employees', 'Employees & skills', Users, <Employees game={game} />],
    ['runtime', 'Desktop runtime', Monitor, <Runtime />],
  ] as const
  useSelection(sections.find(([id]) => id === active)?.[1])
  useEffect(() => {
    const node = content.current!
    const scroll = node.parentElement!
    function follow() {
      const top = scroll.getBoundingClientRect().top
      const sections = Array.from(node.querySelectorAll<HTMLElement>('[data-section]'))
      setActive(sections.findLast(section => section.getBoundingClientRect().top <= top + 24)?.id ?? 'appearance')
    }
    scroll.addEventListener('scroll', follow)
    return () => scroll.removeEventListener('scroll', follow)
  }, [])
  return (
    <Frame sidebar={<>
      <h2>Settings</h2>
      <div className="game-pages">
        {sections.map(([id, label, Icon]) => (
          <button key={id} className={id === active ? 'active' : ''} aria-current={id === active ? 'location' : undefined}
            onClick={() => {
              const section = document.getElementById(id)
              section?.scrollIntoView()
              section?.focus({ preventScroll: true })
            }}><Icon /> {label}</button>
        ))}
      </div>
    </>}>
    <div ref={content} className="settings-page mx-auto w-full max-w-6xl px-4">
      {sections.map(([id, , , element]) => (
        <div data-section="" tabIndex={-1} key={id} id={id}>{element}</div>
      ))}
      <section className="mb-4 flex flex-wrap items-center justify-between gap-3">

        <div className="flex flex-wrap items-center gap-3">
          <span
            role="status"
            data-persistence={persistence}
            className={persistence === 'error' ? 'text-xs text-destructive' : 'flex items-center gap-1 text-xs text-muted-foreground'}
          >
            {persistence === 'saved' && <Check size={14} className="text-primary" />}
            {savingState[persistence]}
          </span>
          <Button
            size="sm" variant="outline" data-pref-reset
            disabled={persistence === 'loading'}
            onClick={() => update({ ...defaults, base, accent })}
          >
            <RotateCcw /> Reset workflow preferences
          </Button>
        </div>
      </section>
    </div>
    </Frame>
  )
}
