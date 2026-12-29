import { emptyOverview } from '../../../../shared/overview'
import { OverviewFields, OverviewSummary } from './Overview'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  Archive,
  ArchiveRestore,
  ArrowRight,
  FolderSync,
  GitBranch,
  ImagePlus,
  Link2,
  Pencil,
  RefreshCw,
  Trash2,
} from 'lucide-react'
import { useNavigate, useParams } from 'react-router'
import { useDraft } from '@/app/drafts'
import { routes } from '@/app/routes'
import { Button } from '@/components/ui/button'
import { Cover } from './Cover'
import { SetupPanel } from './SetupPanel'
import { Feedback, Health, LibraryLink, ProjectName } from './common'
import { pathKeys, useLibrary, type PathKey, type ProjectView } from './store'

const folders: Record<PathKey, string> = {
  unreal: 'Unreal',
  assets: 'Assets',
  builds: 'Builds',
  documentation: 'Documentation',
  references: 'References',
  reports: 'Reports',
}

const confirmations = {
  provision: {
    label: 'Create workspace',
    question: 'Create game folders and initialize Git?',
    text: 'Your plan, cover and asset links will stay with this project. The new Unreal folder will replace any planned Unreal location. Create the game separately in Unreal.',
  },
  remove: {
    label: 'Remove from Studio',
    question: 'Remove this project?',
    text: 'This permanently removes the Studio record, cover, notes and folder links. Files and Git history stay on disk.',
  },
  git: {
    label: 'Initialize Git',
    question: 'Create a local repository?',
    text: 'Studio will initialize Git in this game folder. No existing game files will be staged or pushed.',
  },
} as const

type Confirmation = keyof typeof confirmations

function ConfirmAction({
  action,
  project,
  dismiss,
}: {
  action: Confirmation
  project: ProjectView
  dismiss: () => void
}) {
  const gamesRoot = useLibrary((state) => state.gamesRoot)
  const dialog = useRef<HTMLDialogElement>(null)
  const { busy, run } = useLibrary()
  const navigate = useNavigate()
  const { question, text, label } = confirmations[action]
  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])
  async function confirm() {
    if (!(await run({ type: action, id: project.id }))) return
    if (action === 'remove') navigate(routes.projects, { replace: true })
    else dismiss()
  }
  return (
    <dialog
      ref={dialog}
      aria-labelledby="confirm-title"
      aria-describedby="confirm-note"
      className="project-confirm panel"
      onCancel={(event) => {
        event.preventDefault()
        if (!busy) dismiss()
      }}
    >
      <h2 className="text-xl font-semibold" id="confirm-title">
        {question}
      </h2>
      <p className="font-semibold">{project.name}</p>
      {action === 'provision' && (
        <p className="font-mono text-xs text-muted-foreground">
          {gamesRoot}\{project.name}
        </p>
      )}
      {project.root && <p className="font-mono text-xs text-muted-foreground">{project.root}</p>}
      <p id="confirm-note" className="text-sm text-muted-foreground">
        {text}
      </p>
      <Feedback />
      <div className="project-line justify-end">
        <Button disabled={busy} variant="outline" onClick={dismiss}>
          Cancel
        </Button>
        <Button
          disabled={busy}
          data-confirm-action
          className={action === 'remove' ? 'bg-destructive hover:bg-destructive/90' : ''}
          onClick={() => void confirm()}
        >
          {label}
        </Button>
      </div>
    </dialog>
  )
}

function EditProject({ project, finish }: { project: ProjectView; finish: () => void }) {
  const { busy, run } = useLibrary()
  const [name, setName] = useState(project.name)
  const [description, setDescription] = useState(project.description)
  const [overview, setOverview] = useState(project.overview ?? emptyOverview)
  useDraft(
    name !== project.name ||
    description !== project.description ||
    JSON.stringify(overview) !== JSON.stringify(project.overview ?? emptyOverview),
  )
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (
      await run({
        type: 'edit',
        id: project.id,
        name: name.trim(),
        description: description.trim(),
        overview,
      })
    )
      finish()
  }
  return (
    <form onSubmit={save} className="panel grid gap-4 p-5">
      <ProjectName name={name} onName={setName} />
      <OverviewFields
        overview={overview}
        onOverview={setOverview}
        description={description}
        onDescription={setDescription}
      />
      <p className="setup-note">
        Changes stay in Studio. Copy the latest context after saving to share it with Codex.
      </p>
      {project.root && (
        <p className="text-sm text-muted-foreground">
          Changing the display name leaves game files and folders in place.
        </p>
      )}
      <div className="project-line justify-end">
        <Button type="button" variant="outline" disabled={busy} onClick={finish}>
          Cancel
        </Button>
        <Button type="submit" data-save-project disabled={busy}>
          Save changes
        </Button>
      </div>
    </form>
  )
}

function Locations({ project, initialize }: { project: ProjectView; initialize: () => void }) {
  const { busy, run } = useLibrary()
  const { root, descriptor, engine, kind, id, git, gitIssue } = project
  return (
    <section className="panel divide-y">
      <h2 className="px-5 py-4 text-lg font-semibold">Project connections</h2>
      {root && (
        <div className="project-row">
          <strong>Game folder</strong>
          <code>{root}</code>
          {kind === 'workspace' && (
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => void run({ type: 'relinkRoot', id })}
            >
              <FolderSync />
              Relink folder
            </Button>
          )}
        </div>
      )}
      <div className="project-row">
        <strong>Unreal Engine</strong>
        <div className="grid gap-1">
          {descriptor ? (
            <>
              <span>{engine || 'Unspecified version'}</span>
              <code>{descriptor}</code>
            </>
          ) : (
            <span>
              Choose a .uproject file{kind === 'workspace' ? ' inside this workspace' : ''} when
              ready.
            </span>
          )}
        </div>
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => void run({ type: 'link', id })}
        >
          <Link2 />
          {descriptor ? 'Relink' : 'Link'} .uproject
        </Button>
      </div>
      {root && (
        <div className="project-row">
          <strong>Git</strong>
          <span>
            {gitIssue || (git ? 'Local repository detected' : 'No repository at this location')}
          </span>
          {(!git || gitIssue) && (
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={kind === 'workspace' ? () => void run({ type: 'git', id }) : initialize}
            >
              <GitBranch />
              {kind === 'workspace' ? 'Retry Git setup' : 'Initialize Git'}
            </Button>
          )}
        </div>
      )}
      {pathKeys
        .filter((key) => key !== 'unreal' || !descriptor)
        .map((key) => (
          <div key={key} className="project-row">
            <strong>{folders[key]}</strong>
            <code>{project.paths[key] || 'Not linked'}</code>
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              aria-label={'Choose ' + folders[key] + ' folder'}
              onClick={() => void run({ type: 'map', id, key })}
            >
              {project.paths[key] ? 'Change' : 'Choose'}
            </Button>
          </div>
        ))}
    </section>
  )
}

export function ProjectDetails() {
  const { projectId } = useParams()
  return <Details key={projectId} projectId={projectId} />
}

function Details({ projectId }: { projectId: string | undefined }) {
  const { projects, busy, loaded, run, clearError } = useLibrary()
  const [editing, setEditing] = useState(false)
  const [action, setAction] = useState<Confirmation | null>(null)
  const navigate = useNavigate()
  const project = projects.find((item) => item.id === projectId)
  if (!project)
    return (
      <div className="project-page">
        <LibraryLink />
        <Feedback />
        {loaded && <p>Project no longer registered.</p>}
      </div>
    )
  const { id, name, archived, artwork, status, gitIssue } = project
  function changeAction(value: Confirmation | null) {
    clearError()
    setAction(value)
  }
  async function openStudio() {
    if (await run({ type: 'select', id })) navigate(routes.studio)
  }
  const issues = gitIssue ? [gitIssue, ...project.issues] : project.issues
  return (
    <div className="project-page" data-project-details>
      <div className="project-line">
        <LibraryLink />
        <Button
          className="ml-auto"
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => void run({ type: 'refresh' })}
        >
          <RefreshCw />
          Refresh
        </Button>
        {!archived && !editing && (
          <Button size="sm" data-select-project disabled={busy} onClick={() => void openStudio()}>
            Open Studio
            <ArrowRight />
          </Button>
        )}
      </div>
      {!action && <Feedback />}
      {editing ? (
        <EditProject
          project={project}
          key={id}
          finish={() => {
            clearError()
            setEditing(false)
          }}
        />
      ) : (
        <section className="panel project-profile">
          <Cover artwork={artwork} name={name} />
          <div className="grid min-w-0 gap-3 p-5">
            <div className="project-line">
              <Health status={status} />
              <span className="text-xs text-muted-foreground">
                Created {new Date(project.createdAt).toLocaleDateString()}
              </span>
            </div>
            <h1>{name}</h1>
            {!archived && (
              <div className="project-line">
                <Button
                  size="sm"
                  variant="outline"
                  data-edit-project
                  disabled={busy}
                  onClick={() => {
                    clearError()
                    setEditing(true)
                  }}
                >
                  <Pencil />
                  Edit
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void run({ type: 'artwork', id })}
                >
                  <ImagePlus />
                  {artwork ? 'Change' : 'Add'} cover
                </Button>
                {project.kind === 'plan' && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    data-provision-project
                    onClick={() => changeAction('provision')}
                  >
                    <GitBranch />
                    Create workspace
                  </Button>
                )}
                {artwork && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => void run({ type: 'clearArtwork', id })}
                  >
                    Clear cover
                  </Button>
                )}
              </div>
            )}
          </div>
        </section>
      )}
      {!editing && <OverviewSummary key={id} project={project} />}
      {!archived && !editing && (
        <>
          {issues.length > 0 && (
            <ul className="panel grid gap-1 p-4 text-sm text-amber-200" role="status">
              {issues.map((issue, i) => (
                <li key={i}>{issue}</li>
              ))}
            </ul>
          )}
          <SetupPanel key={id} project={project} />
          <Locations project={project} initialize={() => changeAction('git')} />
        </>
      )}
      {!editing && (
        <div className="project-line">
          {archived ? (
            <Button
              size="sm"
              disabled={busy}
              data-restore-project
              onClick={() => void run({ type: 'restore', id })}
            >
              <ArchiveRestore />
              Restore project
            </Button>
          ) : (
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              data-archive-project
              onClick={() => void run({ type: 'archive', id })}
            >
              <Archive />
              Archive project
            </Button>
          )}
          <Button
            size="sm"
            variant="outline"
            className="ml-auto text-destructive"
            disabled={busy}
            data-remove-project
            onClick={() => changeAction('remove')}
          >
            <Trash2 />
            Remove from Studio
          </Button>
        </div>
      )}
      {action && (
        <ConfirmAction project={project} action={action} dismiss={() => changeAction(null)} />
      )}
    </div>
  )
}
