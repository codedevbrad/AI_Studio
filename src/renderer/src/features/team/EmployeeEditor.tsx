import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { ArrowLeft, ArrowRight, Check, X } from 'lucide-react'
import type { Employee, Profile, TeamMutation } from '../../../../shared/team'
import { Button } from '@/components/ui/button'
import { Portrait } from './Portrait'

interface EditorProps {
  initial?: Employee
  projectName: string
  join: boolean
  busy: boolean
  error: string | null
  submit: (action: TeamMutation) => void
  close: () => void
}

export function EmployeeDialog({
  title,
  close,
  busy,
  children,
}: {
  title: string
  close: () => void
  busy: boolean
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className="emp-dialog panel"
      aria-labelledby="emp-title"
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xl font-semibold" id="emp-title">
          {title}
        </h2>
        <Button variant="outline" size="sm" disabled={busy} aria-label="Close" onClick={close}>
          <X />
        </Button>
      </div>
      {children}
    </dialog>
  )
}

const colours = {
  Lime: '#bafa34',
  Citrus: '#ffc146',
  Tangerine: '#ff8c66',
  Rose: '#ff89ab',
  Lavender: '#bd98ff',
  Sky: '#79b5ff',
  Teal: '#66dedc',
  Mint: '#81e4a7',
}
const steps = ['Identity', 'Appearance', 'Duties', 'Assignment', 'Review']
const fields = {
  name: 'Name',
  role: 'Studio role',
  seniority: 'Seniority',
  specialisation: 'Specialisation',
  responsibilities: 'Responsibilities',
  personality: 'Personality',
}
const limits = {
  name: 80,
  role: 80,
  seniority: 60,
  specialisation: 120,
  responsibilities: 2000,
  personality: 1000,
}

function draftOf(initial?: Employee): Profile {
  const {
    name = '',
    role = '',
    seniority = '',
    specialisation = '',
    responsibilities = '',
    personality = '',
    colour = colours.Sky,
  } = initial ?? {}
  return { name, role, seniority, specialisation, responsibilities, personality, colour }
}

export function EmployeeEditor({
  initial,
  projectName,
  join: defaultJoin,
  submit,
  close,
  error,
  busy,
}: EditorProps) {
  const [profile, setProfile] = useState(() => draftOf(initial))
  const [join, setJoin] = useState(defaultJoin)
  const [stage, setStage] = useState(0)
  const [attempted, setAttempted] = useState(false)
  const form = useRef<HTMLFormElement>(null)
  const editing = !!initial
  const final = editing || stage === steps.length - 1
  useEffect(() => {
    const el = form.current!
    el.closest('dialog')?.scrollTo(0, 0)
    const field = el.querySelector<HTMLElement>('input:not([type=radio]),textarea,input:checked')
    ;(field ?? el).focus({ preventScroll: true })
  }, [stage])

  function field(key: keyof typeof fields, multiline = false) {
    const required = key === 'name' || key === 'role'
    const props = {
      id: 'employee-' + key,
      value: profile[key],
      required,
      maxLength: limits[key],
      onChange: (e: FormEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        setProfile({ ...profile, [key]: e.currentTarget.value })
      },
    }
    return (
      <label className="emp-field">
        <span>
          {fields[key]}
          {!required && <small>Optional</small>}
        </span>
        {multiline ? (
          <textarea rows={3} {...props} />
        ) : (
          <input
            {...props}
            pattern={required ? '.*\\S.*' : undefined}
            title={required ? 'Enter at least one non-space character' : undefined}
          />
        )}
      </label>
    )
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    if (!final) {
      setStage(stage + 1)
      return
    }
    setAttempted(true)
    submit(
      initial
        ? { type: 'edit', profile, employeeId: initial.id }
        : { type: 'create', profile, join },
    )
  }

  return (
    <EmployeeDialog
      title={editing ? 'Edit studio profile' : 'Add employee'}
      close={close}
      busy={busy}
    >
      {!editing && (
        <ol className="emp-steps" aria-label="Profile setup">
          {steps.map((step, i) => (
            <li
              key={step}
              data-reached={i <= stage}
              aria-current={i === stage ? 'step' : undefined}
            >
              {i < stage ? <Check size={13} /> : i + 1} {step}
            </li>
          ))}
        </ol>
      )}
      <form
        ref={form}
        aria-label={editing ? 'Profile' : steps[stage]}
        tabIndex={-1}
        onSubmit={save}
      >
        <fieldset className="grid gap-4 min-w-0" disabled={busy}>
          {editing && (
            <p>
              Changes apply to this employee across games. Existing project roles stay separate.
            </p>
          )}
          {!editing && stage > 0 && (
            <div className="emp-intro">
              <Portrait name={profile.name} colour={profile.colour} />
              <div>
                <h3 className="text-lg font-semibold">{profile.name}</h3>
                <p>{profile.role}</p>
              </div>
            </div>
          )}
          {(editing || stage === 0) && (
            <>
              {field('name')}
              {field('role')}
              {field('seniority')}
            </>
          )}
          {(editing || stage === 1) && (
            <fieldset className="emp-palette">
              <legend>Portrait colour</legend>
              {editing && <Portrait name={profile.name} colour={profile.colour} />}
              {Object.entries(colours).map(([name, colour]) => (
                <label key={name} title={name}>
                  <input
                    data-colour={name}
                    aria-label={name}
                    type="radio"
                    name="colour"
                    className="sr-only"
                    checked={colour.toLowerCase() === profile.colour.toLowerCase()}
                    onChange={() => setProfile({ ...profile, colour })}
                  />
                  <span style={{ backgroundColor: colour }}>
                    <Check size={16} />
                  </span>
                </label>
              ))}
            </fieldset>
          )}
          {(editing || stage === 2) && (
            <>
              {field('specialisation')}
              {field('responsibilities', true)}
              {field('personality', true)}
            </>
          )}
          {!editing && stage === 3 && (
            <>
              <label className="emp-enrol">
                <input
                  id="employee-join"
                  type="checkbox"
                  checked={join}
                  onChange={(e) => setJoin(e.target.checked)}
                />
                <span>Add to {projectName}</span>
              </label>
              <p>
                {join
                  ? 'The employee joins this team with their studio role. You can recruit them into other games later.'
                  : 'Save in the studio directory for future recruitment.'}
              </p>
            </>
          )}
          {!editing && stage === 4 && (
            <>
              <dl className="emp-review">
                {(['seniority', 'specialisation', 'responsibilities', 'personality'] as const).map(
                  (key) => (
                    <div key={key}>
                      <dt>{fields[key]}</dt>
                      <dd>{profile[key].trim() || '—'}</dd>
                    </div>
                  ),
                )}
                <div>
                  <dt>Assignment</dt>
                  <dd>{join ? projectName : 'Studio directory only'}</dd>
                </div>
              </dl>
              <p>Creating an employee saves a profile. No agent session will start.</p>
            </>
          )}
          {attempted && error && (
            <div role="alert" className="text-destructive">
              {error}
            </div>
          )}
          <div className="emp-dialog-actions">
            {!editing && stage > 0 && (
              <Button variant="outline" type="button" onClick={() => setStage(stage - 1)}>
                <ArrowLeft /> Back
              </Button>
            )}
            <Button type="button" className="ml-auto" variant="outline" onClick={close}>
              Cancel
            </Button>
            {final ? (
              <Button key="save" type="submit" data-employee-save>
                {editing ? 'Save changes' : 'Create employee'}
              </Button>
            ) : (
              <Button key="next" type="submit" data-employee-next>
                Continue <ArrowRight />
              </Button>
            )}
          </div>
        </fieldset>
      </form>
    </EmployeeDialog>
  )
}
