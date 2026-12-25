import { StaffingStep } from './StaffingStep'
import { defaultStaffing, type StaffingPlan, type WorkforceSnapshot } from '../../../../shared/staffing'
import { emptyOverview } from '../../../../shared/overview'
import { OverviewFields, OverviewSummary } from './Overview'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Folder,
  GitBranch,
  Link2,
  PenLine,
  Sparkles,
} from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { routes } from '@/app/routes'
import { Button } from '@/components/ui/button'
import { Feedback, LibraryLink, ProjectName, modes, projectURL } from './common'
import { useLibrary, type GameOverview, type Project, type SetupOptions } from './store'
import {
  destination,
  initialSetup,
  roadmapLabels,
  settingsFor,
  sourceError,
  suggestedRepo,
} from './setup'
import { SourceStep } from './SourceStep'
import { CodexBrief } from './CodexBrief'
import './setup.css'

const steps = ['Details', 'Game overview', 'Your studio', 'Repository', 'Review'] as const

function Progress({ step }: { step: number }) {
  return (
    <ol className="setup-progress" aria-label="Project setup">
      {steps.map((title, index) => (
        <li
          key={title}
          aria-current={index === step ? 'step' : undefined}
          data-complete={index < step}
        >
          <span>{index < step ? <Check /> : index + 1}</span>
          {title}
        </li>
      ))}
    </ol>
  )
}

export function NewProject() {
  const navigate = useNavigate()
  const [search] = useSearchParams()
  const selected = search.get('mode')
  const [kind, setKind] = useState<Project['kind']>(
    selected === 'plan' || selected === 'import' ? selected : 'workspace',
  )
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [overview, setOverview] = useState<GameOverview>(emptyOverview)
  const [directory, setDirectory] = useState<WorkforceSnapshot>()
  const [plan, setPlan] = useState<StaffingPlan>()
  const [assembling, setAssembling] = useState(false)
  const teamSize = plan?.groups.reduce((sum, group) => sum + group.employeeIds.length, 0)
  const lead = directory?.employees.find((e) => e.id === plan?.groups[0]?.employeeIds[0])
  const [cover, setCover] = useState(false)
  const [draft, setDraft] = useState<SetupOptions>(() => ({
    ...initialSetup,
    remote: kind === 'workspace' ? 'create' : 'later',
  }))
  const [step, setStep] = useState(0)
  const [problem, setProblem] = useState('')
  const { gamesRoot, busy, loaded, run, clearError } = useLibrary()
  const heading = useRef<HTMLHeadingElement>(null)
  const creating = useRef(false)
  const final = step === steps.length - 1
  const options = settingsFor(kind, draft)
  const preview = gamesRoot.replace(/[\\/]+$/, '') + '\\' + (name.trim() || 'GameName')

  useEffect(() => {
    heading.current?.focus({ preventScroll: true })
    heading.current?.closest('main')?.scrollTo(0, 0)
  }, [step])

  function update(changes: Partial<SetupOptions>) {
    setDraft((current) => ({ ...current, ...changes }))
    setProblem('')
  }
  function changeStep(next: number) {
    clearError()
    setProblem('')
    setStep(next)
  }
  async function assemble() {
    if (assembling) return
    clearError()
    setAssembling(true)
    try {
      const current = await window.studio.workforce()
      if (!current) throw new Error()
      setDirectory(current)
      setPlan(defaultStaffing(current.employees, current.revision))
      changeStep(2)
    } catch {
      setProblem('Unable to load the employee directory. Please try assembling the team again.')
    } finally {
      setAssembling(false)
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || assembling || !loaded || creating.current) return
    if (step === 0) {
      if (kind !== 'import' && !name.trim()) {
        setProblem('Enter a project name or choose an existing Unreal game.')
        return
      }
      if (!draft.repo) update({ repo: suggestedRepo(name) })
    }
    if (step === 1 && !plan) {
      await assemble()
      return
    }
    if (step >= 2 && (!plan || plan.groups.some((g) => !g.employeeIds.length))) {
      setProblem('Each department needs a lead. Create or restore enough employees in Team, then refresh this preview.')
      return
    }
    if (step === 3) {
      const error = sourceError(options)
      if (error) {
        setProblem(error)
        return
      }
    }
    if (!final) {
      changeStep(step + 1)
      return
    }
    creating.current = true
    try {
      const saved = await run({
        type: 'create',
        kind,
        name: name.trim(),
        description: description.trim(),
        overview,
        ...(plan ? { staffing: plan } : {}),
        setup: options,
      })
      if (!saved) return
      const id = useLibrary.getState().activeId
      if (cover && id) await run({ type: 'artwork', id })
      navigate(id ? projectURL(id) : routes.projects, { replace: true })
    } finally {
      creating.current = false
    }
  }
  return (
    <div className="project-page project-create" data-wizard-step={step + 1}>
      <div className="project-line justify-between">
        <LibraryLink />
        <span className="text-xs text-muted-foreground">
          Step {step + 1} of {steps.length}
        </span>
      </div>
      <h1 ref={heading} tabIndex={-1} className="outline-none">
        New project <span className="sr-only">— {steps[step]}</span>
      </h1>
      <Progress step={step} />
      <form className="grid gap-4" onSubmit={submit}>
        <fieldset className="panel grid gap-5 p-5" disabled={!loaded || busy || assembling}>
          <legend className="sr-only">{steps[step]}</legend>
          {step === 0 && (
            <>
              <ProjectName name={name} onName={setName} optional={kind === 'import'} />
              <h2>How will you work with Unreal?</h2>
              <div className="project-modes">
                {(
                  [
                    ['workspace', GitBranch],
                    ['import', Link2],
                    ['plan', PenLine],
                  ] as const
                ).map(([value, Icon]) => (
                  <label key={value}>
                    <input
                      type="radio"
                      className="sr-only"
                      name="mode"
                      value={value}
                      checked={kind === value}
                      onChange={() => {
                        setKind(value)
                        update({
                          remote: value === 'workspace' ? 'create' : 'later',
                          visibility: 'private',
                          push: false,
                        })
                      }}
                    />
                    <span>
                      <Icon />
                      {modes[value].title}
                    </span>
                    <small>{modes[value].hint}</small>
                  </label>
                ))}
              </div>
              <p className="setup-note">
                {kind === 'workspace'
                  ? 'Studio creates an Unreal folder. Create the game in Unreal and link the .uproject when ready.'
                  : kind === 'import'
                    ? 'After review, choose the .uproject in the native picker. Existing files and history stay in place.'
                    : 'Save your choices now. Create a workspace later from Project Settings.'}
              </p>
              {kind === 'workspace' && (
                <div className="setup-location">
                  <Folder className="size-4 text-primary" />
                  <div className="grid gap-1">
                    <span className="text-sm font-semibold">New workspace location</span>
                    <output htmlFor="project-name" className="text-sm font-mono">
                      {preview}
                    </output>
                    <p className="setup-note">Changing the default also applies to future games.</p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void run({ type: 'pickRoot' })}
                  >
                    Change default
                  </Button>
                </div>
              )}
              <label className="setup-check">
                <input
                  type="checkbox"
                  checked={cover}
                  onChange={(e) => setCover(e.target.checked)}
                />
                Choose a project cover after saving
              </label>
            </>
          )}
          {step === 1 && (
            <OverviewFields
              overview={overview}
              onOverview={setOverview}
              description={description}
              onDescription={setDescription}
            />
          )}
          {step === 2 && plan && directory && (
            <>
              <StaffingStep plan={plan} employees={directory.employees} onChange={setPlan} />
              <Button type="button" size="sm" variant="outline" className="justify-self-start"
                onClick={() => void assemble()} disabled={assembling}>
                Refresh and reset team
              </Button>
            </>
          )}
          {step === 3 && (
            <>
              <h2>Source control</h2>
              <SourceStep options={draft} update={update} imported={kind === 'import'} />
              <h2 className="border-t pt-5">Start the game roadmap</h2>
              <div className="project-modes">
                {(
                  [
                    ['empty', PenLine, 'Write your own phases and checks.'],
                    ['unreal', GitBranch, 'Begin with a sequence for Unreal development.'],
                    ['codex', Sparkles, 'Plan together using a brief in Codex.'],
                  ] as const
                ).map(([mode, Icon, hint]) => (
                  <label key={mode}>
                    <input
                      type="radio"
                      className="sr-only"
                      name="roadmap"
                      value={mode}
                      checked={draft.mode === mode}
                      onChange={() => update({ mode })}
                    />
                    <span>
                      <Icon />
                      {roadmapLabels[mode]}
                    </span>
                    <small>{hint}</small>
                  </label>
                ))}
              </div>
              {draft.mode === 'codex' && (
                <CodexBrief project={{ name: name.trim() || 'This game', overview, description }} />
              )}
              <p className="setup-note">
                {kind === 'workspace'
                  ? 'Saved under Documentation/Roadmap in your game repository.'
                  : kind === 'import'
                    ? 'You can approve roadmap setup separately after choosing the game folder.'
                    : 'Studio remembers this choice until you create or link the game.'}
              </p>
            </>
          )}
          {final && (
            <>
              <h2>Review your project</h2>
              <dl className="setup-summary">
                <dt>Name</dt>
                <dd>{name.trim() || 'Use the Unreal file name'}</dd>
                <dt>Studio</dt>
                <dd data-review-staffing>
                  {teamSize} employees · {plan?.groups.length} departments · Led by {lead?.name}
                  <button type="button" className="ml-3 text-primary underline" onClick={() => changeStep(2)}>Review team</button>
                </dd>
                <dt>Cover</dt>
                <dd>{cover ? 'Choose after saving' : 'Default skyline'}</dd>
                <dt>Unreal</dt>
                <dd>
                  {modes[kind].title}
                  {kind === 'workspace' && <code className="block">{preview}</code>}
                </dd>
                <dt>Branch</dt>
                <dd>{kind === 'import' ? 'Preserve existing Git history' : options.branch}</dd>
                <dt>GitHub</dt>
                <dd>
                  {options.remote === 'later'
                    ? 'Set up later'
                    : (options.remote === 'create'
                        ? 'Create ' + options.visibility + ' repository '
                        : 'Connect to ') + destination(options)}
                </dd>
                <dt>Publication</dt>
                <dd>
                  {options.push ? 'Ask before publishing the initial scaffold' : 'Keep local'}
                </dd>
                <dt>Roadmap</dt>
                <dd>{roadmapLabels[options.mode]}</dd>
              </dl>
              <OverviewSummary project={{ name, description, overview }} review />
              <p className="setup-note">
                {kind === 'import'
                  ? 'Choose the .uproject next. Existing game files stay intact.'
                  : kind === 'plan'
                    ? 'The plan and team will be saved locally.'
                    : 'Studio will create folders, instructions, a roadmap and a local Git repository.'}{' '}
                No files will be published in this step.
              </p>
            </>
          )}
        </fieldset>
        {problem && (
          <p role="alert" className="project-error text-sm">
            {problem}
          </p>
        )}
        <Feedback />
        <div className="project-line">
          {step > 0 && (
            <Button
              type="button"
              variant="outline"
              disabled={busy || assembling}
              data-previous-step
              onClick={() => changeStep(step - 1)}
            >
              <ArrowLeft />
              Back
            </Button>
          )}
          <Button asChild variant="outline" className="ml-auto">
            <Link to={routes.projects}>Cancel</Link>
          </Button>
          {final ? (
            <Button key="create" type="submit" disabled={busy || !loaded} data-create-project>
              {kind === 'workspace'
                ? 'Create workspace'
                : kind === 'plan'
                  ? 'Save plan'
                  : 'Choose .uproject'}
            </Button>
          ) : (
            <Button key="continue" type="submit" data-next-step disabled={busy || assembling || !loaded}>
              {assembling ? 'Loading workforce…' : step === 1 ? 'Assemble team' : 'Continue'}
              <ArrowRight />
            </Button>
          )}
        </div>
      </form>
    </div>
  )
}
