import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { type ProjectView, type SetupStep, useLibrary } from './store'
import { continueSetup, destination, roadmapLabels } from './setup'
import { CodexBrief } from './CodexBrief'

export function SetupPanel({ project }: { project: ProjectView }) {
  const { busy, activeId, run } = useLibrary()
  const { setup, setupStep: step, id } = project
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  if (!setup || !step) return null
  const { mode, remote, branch, visibility } = setup
  const target = destination(setup)
  const needsAction = step !== 'done' && !!project.root
  const requiresGit = step !== 'roadmap' && (!project.git || !!project.gitIssue)
  const inactive = activeId !== id
  const label =
    step === 'roadmap'
      ? 'Initialize roadmap'
      : step === 'push'
        ? 'Review publication'
        : remote === 'create'
          ? 'Create ' + visibility + ' repository'
          : 'Connect existing repository'

  async function act(choice: 'resume' | 'connect' | 'skip') {
    if (!setup || pending || busy || inactive) return
    setPending(true)
    setError('')
    try {
      const next: SetupStep | null =
        choice === 'skip'
          ? step === 'roadmap' && remote !== 'later'
            ? 'remote'
            : 'done'
          : await continueSetup({ ...project, setup }, window.studio, choice === 'connect')
      if (!next) {
        setError('Setup paused. You can continue later.')
        return
      }
      if (!(await run({ type: 'setupStep', id, step: next })))
        setError('Could not record progress. Retry to check the existing setup.')
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : 'Unable to finish setup. Retry when ready.',
      )
    } finally {
      setPending(false)
    }
  }

  if (!needsAction && mode !== 'codex' && project.kind !== 'plan') return null
  return (
    <section className="panel grid gap-3 p-5" data-setup-stage={step}>
      {needsAction && (
        <>
          <h2 className="font-semibold">
            {step === 'roadmap'
              ? 'Game roadmap'
              : step === 'push'
                ? 'Initial publication'
                : 'GitHub setup'}
          </h2>
          <p className="setup-note">
            {step === 'roadmap' ? (
              <>
                Initialize <strong>{roadmapLabels[mode]}</strong> under{' '}
                <code>{project.root}\Documentation\Roadmap</code>. Existing plans will be preserved.
              </>
            ) : step === 'push' ? (
              <>
                Review the initial scaffold on <code>{branch}</code> before publishing it to{' '}
                <strong>{target}</strong>.
              </>
            ) : (
              <>
                Confirm the connection to <strong>{target}</strong>. Publication is separate.
              </>
            )}
          </p>
          {inactive ? (
            <p className="setup-note">Switch to this project before resuming setup.</p>
          ) : (
            <>
              {requiresGit && (
                <p className="setup-note">Finish Git setup under Project connections first.</p>
              )}
              <div className="project-line">
                <Button
                  data-resume-setup
                  size="sm"
                  disabled={pending || busy || requiresGit}
                  onClick={() => void act('resume')}
                >
                  {pending ? 'Working…' : label}
                </Button>
                {step === 'remote' && remote === 'create' && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={pending || busy || requiresGit}
                    onClick={() => void act('connect')}
                  >
                    Connect if already created
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  disabled={pending || busy}
                  data-skip-setup
                  onClick={() => void act('skip')}
                >
                  {step === 'roadmap'
                    ? 'Skip roadmap'
                    : step === 'push'
                      ? 'Skip publication'
                      : 'Skip GitHub'}
                </Button>
              </div>
              {error && (
                <p className="text-sm text-amber-200" role="alert">
                  {error}
                </p>
              )}
            </>
          )}
        </>
      )}
      {project.kind === 'plan' && (
        <p className="setup-note">
          {roadmapLabels[mode]} · Workspace branch <code>{branch}</code>
          {target && ' · GitHub ' + target}. Create a workspace or link your game to continue.
        </p>
      )}
      {mode === 'codex' && <CodexBrief name={project.name} />}
    </section>
  )
}
