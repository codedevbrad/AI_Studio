import { useState, type FormEvent } from 'react'
import { Folder, GitBranch, Link2, PenLine } from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { routes } from '@/app/routes'
import { Button } from '@/components/ui/button'
import { Feedback, LibraryLink, ProjectFields, modes, projectURL } from './common'
import { useLibrary, type Project } from './store'

export function NewProject() {
  const navigate = useNavigate()
  const [search] = useSearchParams()
  const selected = search.get('mode')
  const [mode, setMode] = useState<Project['kind']>(
    selected === 'plan' || selected === 'import' ? selected : 'workspace',
  )
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const { gamesRoot, busy, loaded, run, clearError } = useLibrary()
  const preview = gamesRoot.replace(/[\\/]+$/, '') + '\\' + (name.trim() || 'GameName')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (await run({ type: 'create', name: name.trim(), description: description.trim(), kind: mode })) {
      const id = useLibrary.getState().activeId
      navigate(id ? projectURL(id) : routes.projects, { replace: true })
    }
  }

  return (
    <div className="project-page project-create">
      <LibraryLink />
      <h1>New project</h1>
      <form onSubmit={submit}>
        <fieldset className="grid gap-5" disabled={!loaded || busy}>
          <legend className="sr-only">Choose how to start</legend>
          <div className="project-modes">
            {(
              [
                ['workspace', GitBranch],
                ['import', Link2],
                ['plan', PenLine],
              ] as const
            ).map(([kind, Icon]) => (
              <label key={kind}>
                <input
                  type="radio"
                  name="mode"
                  value={kind}
                  className="sr-only"
                  checked={mode === kind}
                  onChange={() => {
                    clearError()
                    setMode(kind)
                  }}
                />
                <span>
                  <Icon />
                  {modes[kind].title}
                </span>
                <small>{modes[kind].hint}</small>
              </label>
            ))}
          </div>
          <div className="panel grid gap-4 p-5">
            <ProjectFields
              name={name}
              description={description}
              onName={setName}
              onDescription={setDescription}
              optional={mode === 'import'}
            />
            {mode === 'workspace' && (
              <div className="grid gap-1 border-t pt-4">
                <span className="flex items-center gap-2 text-sm font-semibold">
                  <Folder className="size-4 text-primary" />
                  Destination
                </span>
                <output className="font-mono text-sm" htmlFor="project-name">
                  {preview}
                </output>
                <p className="text-sm text-muted-foreground">
                  Includes Unreal, Assets, Builds, documentation and a first local commit if Git is
                  configured. Create the game in Unreal separately.
                </p>
              </div>
            )}
            {mode === 'import' && (
              <p className="text-sm text-muted-foreground">
                Choose the Unreal descriptor in the next window. Studio will leave existing files and Git
                history untouched.
              </p>
            )}
          </div>
        </fieldset>
        <div className="mt-4 grid gap-4">
          <Feedback />
          <div className="project-line justify-end">
            <Button asChild variant="outline">
              <Link to={routes.projects}>Cancel</Link>
            </Button>
            <Button type="submit" disabled={busy || !loaded} data-create-project>
              {mode === 'workspace'
                ? 'Create workspace'
                : mode === 'import'
                  ? 'Choose .uproject'
                  : 'Save plan'}
            </Button>
          </div>
        </div>
      </form>
    </div>
  )
}
