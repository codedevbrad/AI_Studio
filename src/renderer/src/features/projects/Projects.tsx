import { useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  FilePlus2,
  FolderPlus,
  Link2,
  Plus,
  RefreshCw,
  Search,
} from 'lucide-react'
import { Link, useSearchParams } from 'react-router'
import { routes } from '@/app/routes'
import { Button } from '@/components/ui/button'
import { Cover } from './Cover'
import { Feedback, Health, modes, projectURL } from './common'
import { useLibrary, type ProjectView } from './store'
import './projects.css'

export { NewProject } from './NewProject'
export { ProjectDetails } from './ProjectDetails'

function StartingPoints() {
  return (
    <section className="grid gap-4">
      <h2 className="text-muted-foreground">Start your first project</h2>
      <div className="project-grid">
        {(
          [
            ['workspace', FolderPlus, 'sun'],
            ['import', Link2, 'blue'],
            ['plan', FilePlus2, 'joy'],
          ] as const
        ).map(([kind, Icon, seed]) => (
          <Link className="panel project-card" key={kind} to={routes.newProject + '?mode=' + kind}>
            <Cover name={seed} artwork={null} />
            <div className="grid gap-2 p-5">
              <h3 className="flex items-center gap-2 text-base font-semibold">
                <Icon className="size-4 text-primary" />
                {modes[kind].title}
                <ArrowUpRight className="ml-auto size-4 text-muted-foreground" />
              </h3>
              <p className="text-sm text-muted-foreground">{modes[kind].hint}</p>
            </div>
          </Link>
        ))}
      </div>
    </section>
  )
}

function ProjectCard({ project, active }: { project: ProjectView; active: boolean }) {
  const { name, description, id, status, engine, kind, artwork, lastOpenedAt, updatedAt } = project
  const date = lastOpenedAt || updatedAt
  const summary = project.descriptor
    ? engine
      ? 'Unreal ' + engine
      : 'Unreal project'
    : kind === 'workspace'
      ? 'Workspace'
      : 'Plan'
  return (
    <Link data-project-card={id} className="panel project-card" to={projectURL(id)}>
      <div className="relative">
        <Cover artwork={artwork} name={name} />
        {active && (
          <span className="absolute top-3 left-3 rounded bg-background px-2 py-1 text-xs font-semibold text-primary">
            In Studio
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex items-center gap-2">
          <h2 className="mr-auto min-w-0 truncate text-lg font-semibold" title={name}>
            {name}
          </h2>
          <Health status={status} />
        </div>
        {description && <p className="line-clamp-2 text-sm text-muted-foreground">{description}</p>}
        <div className="mt-auto flex items-center gap-3 border-t pt-3 text-xs text-muted-foreground">
          <span className="min-w-0 truncate" title={summary}>
            {summary}
          </span>
          <time className="ml-auto shrink-0" dateTime={date}>
            {lastOpenedAt ? 'Opened' : 'Updated'} {new Date(date).toLocaleDateString()}
          </time>
          <ArrowRight className="size-4 shrink-0" />
        </div>
      </div>
    </Link>
  )
}

export function Projects() {
  const { projects, activeId, loaded, busy, run } = useLibrary()
  const [params, setParams] = useSearchParams()
  const archived = params.has('archived')
  const [query, setQuery] = useState('')
  const visible = projects.filter((project) => project.archived === archived)
  const found = visible.filter((project) =>
    project.name.toLocaleLowerCase().includes(query.toLocaleLowerCase().trim()),
  )
  return (
    <div className="project-page" data-projects>
      <div className="project-line">
        <h1 className="mr-auto">Projects</h1>
        <Button
          variant="outline"
          disabled={busy}
          aria-label="Refresh library"
          title="Refresh library"
          onClick={() => void run({ type: 'refresh' })}
        >
          <RefreshCw />
        </Button>
        {loaded && (
          <Button asChild>
            <Link to={routes.newProject}>
              <Plus /> New project
            </Link>
          </Button>
        )}
      </div>
      <Feedback />
      {loaded &&
        (projects.length === 0 ? (
          <StartingPoints />
        ) : (
          <>
            <div className="project-line">
              <div
                className="flex gap-1 rounded-lg border bg-card p-1"
                role="group"
                aria-label="Filter projects"
              >
                {[false, true].map((flag) => (
                  <Button
                    key={String(flag)}
                    size="sm"
                    variant="outline"
                    className="border-transparent aria-pressed:bg-muted aria-pressed:text-primary"
                    aria-pressed={archived === flag}
                    onClick={() => setParams(flag ? { archived: '1' } : {})}
                  >
                    {flag ? 'Archived' : 'Current'} ·{' '}
                    {projects.filter((p) => p.archived === flag).length}
                  </Button>
                ))}
              </div>
              <label className="project-search">
                <Search />
                <input
                  type="search"
                  placeholder="Find a project"
                  aria-label="Find a project"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </label>
            </div>
            {found.length ? (
              <div className="project-grid">
                {found.map((project) => (
                  <ProjectCard key={project.id} project={project} active={activeId === project.id} />
                ))}
              </div>
            ) : (
              <p className="panel p-8 text-center text-muted-foreground" role="status">
                {visible.length
                  ? 'No names match your search.'
                  : archived
                    ? 'No archived projects.'
                    : 'No current projects. Restore one from Archived or create a new project.'}
              </p>
            )}
          </>
        ))}
    </div>
  )
}
