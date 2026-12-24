import { useEffect, useRef } from 'react'
import { ArrowLeft, CheckCircle2, CircleAlert, LoaderCircle, X } from 'lucide-react'
import { Link } from 'react-router'
import { routes } from '@/app/routes'
import { Button } from '@/components/ui/button'
import { type Project, type ProjectView, useLibrary } from './store'

export const modes = {
  workspace: { title: 'New workspace', hint: 'Create game folders and a local Git repository.' },
  import: { title: 'Link Unreal game', hint: 'Register an existing .uproject file in place.' },
  plan: { title: 'Planning only', hint: 'Save an idea in Studio without creating files.' },
} as const satisfies Record<Project['kind'], { title: string; hint: string }>

export const projectURL = (id: string) => routes.projects + '/' + encodeURIComponent(id)

export function LibraryLink() {
  return (
    <Link className="project-back" to={routes.projects}>
      <ArrowLeft /> Projects
    </Link>
  )
}

export function Feedback() {
  const { busy, error, clearError, loaded, run } = useLibrary()
  const alert = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (error) alert.current?.scrollIntoView({ block: 'nearest' })
  }, [error])
  if (error)
    return (
      <div ref={alert} role="alert" className="project-note project-error">
        <CircleAlert />
        <span>{error}</span>
        {loaded ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            aria-label="Dismiss error"
            onClick={clearError}
          >
            <X />
          </Button>
        ) : (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => void run({ type: 'refresh' })}
          >
            Try again
          </Button>
        )}
      </div>
    )
  if (!loaded || busy)
    return (
      <div role="status" className="project-note">
        <LoaderCircle className="motion-safe:animate-spin" />
        {loaded ? 'Updating library…' : 'Loading projects…'}
      </div>
    )
  return null
}

export function Health({ status }: Pick<ProjectView, 'status'>) {
  const Icon =
    status === 'Connected'
      ? CheckCircle2
      : status === 'Disconnected' || status === 'Attention'
        ? CircleAlert
        : null
  return (
    <span className="project-health" data-health={status}>
      {Icon && <Icon />}
      {status}
    </span>
  )
}

export function ProjectFields({
  name,
  description,
  onName,
  onDescription,
  optional = false,
}: {
  name: string
  description: string
  onName: (value: string) => void
  onDescription: (value: string) => void
  optional?: boolean
}) {
  return (
    <>
      <label className="project-field">
        <span>Project name{optional && ' (optional)'}</span>
        <input
          type="text"
          autoComplete="off"
          id="project-name"
          name="name"
          value={name}
          maxLength={80}
          required={!optional}
          pattern={optional ? undefined : '.*\\S.*'}
          onChange={(event) => onName(event.target.value)}
          placeholder={optional ? 'Use the Unreal file name' : 'Name your game'}
        />
      </label>
      <label className="project-field">
        <span>
          Description <span className="font-normal text-muted-foreground">(optional)</span>
        </span>
        <textarea
          id="project-description"
          rows={3}
          name="description"
          value={description}
          maxLength={2000}
          onChange={(event) => onDescription(event.target.value)}
          placeholder="What are you making?"
        />
      </label>
    </>
  )
}
