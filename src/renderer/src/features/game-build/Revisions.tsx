import { useState } from 'react'
import { useDraft } from '@/app/drafts'
import { ArrowLeft, ArrowRight, GitCommitHorizontal, Plus } from 'lucide-react'
import { Link } from 'react-router'
import { projectURL } from '@/features/projects/common'
import { ContributionFields, type Evidence } from './Contributions'
import { Button } from '@/components/ui/button'
import {
  workTypes,
  type BuildRevision,
  type BuildSnapshot,
  type Feature,
  type WorkType,
} from '../../../../shared/game-build'
import type { BuildSession } from './BuildProvider'
import { lockedFeature } from './build-views'

export const revisionId = (n: number) => 'R' + String(n).padStart(3, '0')
const when = (r: BuildRevision) =>
  new Date(r.createdAt).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })

export function Revisions({
  records,
  openRevision,
  decisions = false,
}: {
  records: BuildRevision[]
  openRevision: (number: number) => void
  decisions?: boolean
}) {
  const [limit, setLimit] = useState(30)
  if (!records.length)
    return (
      <p className="gb-panel gb-text">
        No revisions yet. Open a feature to record what changed and why.
      </p>
    )
  return (
    <div className="gb-stack">
      <ol className={decisions ? 'gb-decision-grid' : 'gb-history'}>
        {records.slice(0, limit).map((r, i) => (
          <li key={r.number}>
            {!decisions && (i === 0 || when(records[i - 1]!) !== when(r)) && <h3>{when(r)}</h3>}
            <button
              data-revision={r.number}
              data-kind={r.kind}
              onClick={() => openRevision(r.number)}
            >
              <span className="gb-between">
                <small className="gb-tag">
                  {revisionId(r.number)} · {r.kind}
                </small>
                <small>{r.milestoneTitle ?? 'Independent work'}</small>
              </span>
              <strong>{r.title}</strong>
              {decisions && <span className="gb-text">{r.reason}</span>}
              <small>
                {r.featureTitle} · {r.employeeName ?? 'Unattributed'}
                {r.commit && ' · ' + r.commit.slice(0, 9)}
              </small>
            </button>
          </li>
        ))}
      </ol>
      {limit < records.length && (
        <Button variant="outline" onClick={() => setLimit(limit + 30)}>
          Older entries ({records.length - limit} remaining)
        </Button>
      )}
    </div>
  )
}

export function RevisionDetail({
  build,
  record,
  back,
  openFeature,
}: {
  build: BuildSnapshot
  record: BuildRevision
  back: () => void
  openFeature: (id: string) => void
}) {
  const current = build.features.find((f) => f.id === record.featureId)
  return (
    <div className="gb-stack" data-revision-detail>
      <div className="gb-between">
        <Button size="sm" variant="outline" onClick={back}>
          <ArrowLeft /> Back
        </Button>
        <Button size="sm" variant="outline" onClick={() => openFeature(record.featureId)}>
          Open feature <ArrowRight />
        </Button>
      </div>
      <div className="gb-panel gb-stack">
        <div className="gb-between">
          <small className="gb-tag">
            {revisionId(record.number)} · {record.kind}
          </small>
          <small>{new Date(record.createdAt).toLocaleString()}</small>
        </div>
        <h2>{record.title}</h2>
        <small>
          {record.featureTitle} · {record.milestoneTitle ?? 'Independent work'} ·{' '}
          {record.employeeName ?? 'Unattributed'}
        </small>
        {current && current.title !== record.featureTitle && <p>Now called {current.title}</p>}
        <h3>Decision and reasoning</h3>
        <p className="gb-text">{record.reason}</p>
        <h3>Verification</h3>
        <p className="gb-text">{record.verification || 'No check recorded'}</p>
        {!!record.paths.length && <h3>Affected files</h3>}
        {record.paths.map((path) => (
          <Link
            key={path}
            className="gf-link"
            data-revision-file
            to={
              projectURL(build.projectId) +
              '/game-files?' +
              new URLSearchParams({ file: path, tab: 'tree' })
            }
          >
            {path}
          </Link>
        ))}
        {record.commit && (
          <small>
            <GitCommitHorizontal className="inline" /> {record.commit}
          </small>
        )}
      </div>
    </div>
  )
}

export function FeatureHistory({
  feature,
  build,
  save,
  error,
  openRevision,
}: BuildSession & {
  feature: Feature
  openRevision: (number: number) => void
}) {
  const [editing, setEditing] = useState(false)
  const records = build.revisions.filter((r) => r.featureId === feature.id)
  return (
    <>
      <div className="gb-between">
        <h3>Revisions · {records.length}</h3>
        {!editing && (
          <Button size="sm" variant="outline" data-new-revision onClick={() => setEditing(true)}>
            <Plus /> Record revision
          </Button>
        )}
      </div>
      {editing && (
        <RevisionForm
          feature={feature}
          build={build}
          save={save}
          error={error}
          close={() => setEditing(false)}
        />
      )}
      <Revisions records={records} openRevision={openRevision} />
    </>
  )
}

function RevisionForm({
  feature,
  build,
  save,
  close,
  error,
}: Pick<BuildSession, 'build' | 'save' | 'error'> & {
  feature: Feature
  close: () => void
}) {
  const [title, setTitle] = useState('')
  const [kind, setKind] = useState<WorkType>(feature.kind)
  const [reason, setReason] = useState('')
  const [verification, setVerification] = useState('')
  const locked = lockedFeature(build, feature)
  const [independent, setIndependent] = useState(!feature.milestoneId)
  const outside = locked || !feature.milestoneId || independent
  const [evidence, setEvidence] = useState<Evidence>({ employeeId: null, commit: null })
  const [paths, setPaths] = useState<string[]>([])
  const [pending, setPending] = useState(false)
  useDraft(
    !!title || !!reason || !!verification || kind !== feature.kind ||
    independent !== !feature.milestoneId || !!evidence.employeeId || !!evidence.commit ||
    paths.length > 0,
  )
  const links = build.links.filter((l) => l.featureId === feature.id)
  async function submit() {
    if (pending) return
    setPending(true)
    const ok = await save({
      type: 'revision',
      value: {
        title,
        kind,
        featureId: feature.id,
        independent: outside,
        reason,
        verification,
        ...evidence,
        paths,
      },
    })
    if (ok) close()
    else setPending(false)
  }
  return (
    <form
      className="gb-panel gb-form"
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      <fieldset disabled={pending} className="gb-stack">
        <label>
          What changed?
          <input
            id="revision-title"
            required
            maxLength={120}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <label>
          Work type
          <select
            id="revision-kind"
            value={kind}
            onChange={(e) => setKind(e.target.value as WorkType)}
          >
            {workTypes.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <label>
          Why was this approach chosen?
          <textarea
            id="revision-reason"
            required
            maxLength={4000}
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        <label>
          Testing and open questions
          <textarea
            id="revision-check"
            maxLength={4000}
            rows={2}
            value={verification}
            onChange={(e) => setVerification(e.target.value)}
          />
        </label>
        <ContributionFields id={build.projectId} value={evidence} onChange={setEvidence} />
        {feature.milestoneId && (
          <label className="gb-check">
            <input
              id="revision-independent"
              type="checkbox"
              checked={outside}
              disabled={locked}
              onChange={(e) => setIndependent(e.target.checked)}
            />{' '}
            {locked
              ? 'Record outside the approved milestone'
              : 'Record outside the feature’s milestone'}
          </label>
        )}
        {!!links.length && (
          <fieldset>
            <legend>Affected files</legend>
            {links.map(({ path }) => (
              <label key={path} className="gb-check">
                <input
                  type="checkbox"
                  checked={paths.includes(path)}
                  onChange={(e) =>
                    setPaths(e.target.checked ? [...paths, path] : paths.filter((p) => p !== path))
                  }
                />
                {path}
              </label>
            ))}
          </fieldset>
        )}
        {error && (
          <p role="alert" className="text-amber-200">
            {error}
          </p>
        )}
        <small>
          Saved revisions keep their original context. Add another revision to document a
          correction.
        </small>
        <div className="flex flex-wrap gap-2">
          <Button data-save-revision disabled={!title.trim() || !reason.trim()}>
            Save revision
          </Button>
          <Button type="button" variant="outline" onClick={close}>
            Cancel
          </Button>
        </div>
      </fieldset>
    </form>
  )
}
