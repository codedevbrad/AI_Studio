import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import {
  categories,
  statuses,
  workTypes,
  type BuildChange,
  type BuildSnapshot,
  type Feature,
  type FeatureInput,
  type Milestone,
} from '../../../../shared/game-build'
import { useTaskProgress } from './TaskProgress'
import './editors.css'

export interface FormActions {
  save: (change: BuildChange) => Promise<boolean>
  onClose: () => void
  error?: string | null
}

function BuildDialog({
  title,
  action,
  children,
  save,
  onClose,
  error,
  afterSave,
}: FormActions & {
  title: string
  action: Extract<BuildChange, { type: 'milestone' | 'feature' }>
  children: ReactNode
  afterSave: () => void
}) {
  // The save function captures the version that supplied this draft. Keep
  // that version even while the underlying build refreshes in the background.
  const [saveDraft] = useState(() => save)
  const dialog = useRef<HTMLDialogElement>(null)
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  useLayoutEffect(() => {
    const element = dialog.current!
    element.showModal()
    element.querySelector<HTMLElement>('input:not([readonly]), textarea')?.focus()
    return () => element.close()
  }, [])
  async function submit() {
    if (pending) return
    setPending(true)
    setFailed(false)
    try {
      if (await saveDraft(action)) {
        afterSave()
        onClose()
      } else setFailed(true)
    } catch {
      setFailed(true)
    } finally {
      setPending(false)
    }
  }
  return (
    <dialog
      className="panel build-editor"
      ref={dialog}
      aria-labelledby="build-editor-title"
      onCancel={(event) => {
        event.preventDefault()
        if (!pending) onClose()
      }}
    >
      <h2 id="build-editor-title" className="mb-4 text-xl font-semibold">
        {title}
      </h2>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          void submit()
        }}
      >
        <fieldset disabled={pending} className="grid min-w-0 gap-4">
          {children}
          {failed && (
            <p role="alert" className="text-sm text-destructive">
              {error || 'Unable to save. Review the details and try again.'}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button data-save-build type="submit" disabled={!action.value.title.trim()}>
              {pending ? 'Saving…' : action.id ? 'Save changes' : 'Create ' + action.type}
            </Button>
          </div>
        </fieldset>
      </form>
    </dialog>
  )
}

function BriefFields({
  title,
  description,
  pinned,
  onTitle,
  onDescription,
}: {
  title: string
  description: string
  pinned: boolean
  onTitle: (text: string) => void
  onDescription: (text: string) => void
}) {
  return (
    <>
      <label>
        Title
        <input
          id="build-title"
          required
          maxLength={120}
          readOnly={pinned}
          value={title}
          onChange={(e) => onTitle(e.target.value)}
        />
      </label>
      <label>
        Description
        <textarea
          id="build-description"
          rows={4}
          maxLength={4000}
          value={description}
          onChange={(e) => onDescription(e.target.value)}
        />
      </label>
    </>
  )
}

export function MilestoneForm({
  milestone,
  onSaved,
  ...actions
}: FormActions & { milestone: Milestone | null; onSaved: () => void }) {
  const [title, setTitle] = useState(milestone?.title ?? '')
  const [description, setDescription] = useState(milestone?.description ?? '')
  return (
    <BuildDialog
      {...actions}
      title={milestone ? 'Edit milestone' : 'New milestone'}
      action={{
        type: 'milestone',
        id: milestone?.id ?? null,
        value: { title: title.trim(), description: description.trim() },
      }}
      afterSave={onSaved}
    >
      <BriefFields
        title={title}
        description={description}
        pinned={!!milestone?.foundation}
        onTitle={setTitle}
        onDescription={setDescription}
      />
    </BuildDialog>
  )
}

export function FeatureForm({
  feature,
  milestoneId,
  build,
  onSaved,
  ...actions
}: FormActions & {
  feature: Feature | null
  milestoneId: string | null
  build: BuildSnapshot
  onSaved?: (id: string | null) => void
}) {
  const [value, setValue] = useState<FeatureInput>(() => ({
    title: feature?.title ?? '',
    description: feature?.description ?? '',
    milestoneId: feature ? feature.milestoneId : milestoneId,
    category: feature?.category ?? categories[0],
    kind: feature?.kind ?? workTypes[0],
    status: feature?.status ?? statuses[0],
  }))
  const pinned = !!feature?.foundation
  const counts = useTaskProgress()?.features.get(feature?.id ?? '')
  const preventDone = !!feature && feature.status !== 'Done' && !counts?.ready
  return (
    <BuildDialog
      {...actions}
      title={feature ? 'Edit feature' : 'New feature'}
      action={{
        type: 'feature',
        id: feature?.id ?? null,
        value: { ...value, title: value.title.trim(), description: value.description.trim() },
      }}
      afterSave={() => onSaved?.(value.milestoneId)}
    >
      <BriefFields
        title={value.title}
        description={value.description}
        pinned={pinned}
        onTitle={(title) => setValue({ ...value, title })}
        onDescription={(description) => setValue({ ...value, description })}
      />
      <div className="build-form-fields">
        <label>
          Milestone
          <select
            id="build-milestone"
            value={value.milestoneId ?? ''}
            disabled={pinned}
            onChange={(e) => setValue({ ...value, milestoneId: e.target.value || null })}
          >
            {build.milestones.map((m) => (
              <option key={m.id} value={m.id} disabled={!!m.approvedAt}>
                {m.title}
                {m.approvedAt && ' · Approved'}
              </option>
            ))}
            <option value="">Independent work</option>
          </select>
        </label>
        <label>
          Status
          <select
            id="build-status"
            value={value.status}
            onChange={(e) => setValue({ ...value, status: statuses[e.target.selectedIndex]! })}
          >
            {statuses.map((s) => (
              <option key={s} value={s} disabled={s === 'Done' && preventDone}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label>
          Category
          <select
            id="build-category"
            value={value.category}
            disabled={pinned}
            onChange={(e) => setValue({ ...value, category: categories[e.target.selectedIndex]! })}
          >
            {categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label>
          Work type
          <select
            id="build-kind"
            value={value.kind}
            disabled={pinned}
            onChange={(e) => setValue({ ...value, kind: workTypes[e.target.selectedIndex]! })}
          >
            {workTypes.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
      </div>
      {preventDone && (
        <p className="text-sm text-amber-200" data-progress-blocked>
          {!counts
            ? 'Verify task progress before marking this feature Done.'
            : counts.atRisk
              ? 'Resolve unmet prerequisites before marking this feature Done.'
              : 'Finish the required tasks before marking this feature Done.'}
        </p>
      )}
      {pinned && (
        <p className="text-sm text-muted-foreground">
          This foundation stays pinned to Concept &amp; Planning.
        </p>
      )}
    </BuildDialog>
  )
}
