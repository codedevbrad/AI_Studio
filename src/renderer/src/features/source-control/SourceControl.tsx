import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowUpRight,
  Check,
  CircleAlert,
  CloudUpload,
  ExternalLink,
  FileStack,
  GitBranch,
  GitCommitHorizontal,
  RefreshCw,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useDraft } from '@/app/drafts'
import type { ProjectView } from '../../../../shared/projects'
import type { RepositoryAction, RepositoryInfo } from '../../../../shared/repositories'
import './source-control.css'

export function SourceControl({ project }: { project: ProjectView }) {
  return <RepositoryPanel key={project.id} project={project} />
}

function RepositoryPanel({ project }: { project: ProjectView }) {
  const [info, setInfo] = useState<RepositoryInfo | null>(null)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [mode, setMode] = useState<'create' | 'connect'>('connect')
  const [repo, setRepo] = useState('')
  const [owner, setOwner] = useState('')
  const initialName = project.name.trim().replace(/[^a-z\d_.-]+/gi, '-').slice(0, 100)
  const [name, setName] = useState(initialName)
  const [isPublic, setPublic] = useState(false)
  const [account, setAccount] = useState<string | null>(null)
  const [connected, setConnected] = useState('')
  const [created, setCreated] = useState<{ owner: string; name: string; isPublic: boolean }>()
  useDraft(
    repo.trim() !== connected ||
    owner.trim() !== (created?.owner ?? account ?? '') ||
    name.trim() !== (created?.name ?? initialName) ||
    isPublic !== (created?.isPublic ?? false),
  )
  const revision = useRef(0)

  const request = useCallback(
    async (action: RepositoryAction) => {
      const current = ++revision.current
      setBusy(true)
      setError('')
      setMessage('')
      try {
        const reply = await window.studio.repository(project.id, action)
        if (revision.current !== current) return
        if (!reply.ok) {
          setError(reply.error)
          return
        }
        const { info: data } = reply
        if (!reply.cancelled && action.type === 'connect') setConnected(action.repo)
        if (!reply.cancelled && action.type === 'create') {
          setCreated({
            owner: action.owner,
            name: action.name,
            isPublic: action.visibility === 'public',
          })
        }
        if (action.type !== 'account' && action.type !== 'check') setInfo(data)
        if (data.cli !== null) {
          setAccount(data.account)
          if (data.account) setOwner((value) => value || data.account || '')
        }
        if (data.accountError) setError(data.accountError)
        else setMessage(reply.message)
      } catch {
        if (revision.current === current)
          setError('Cannot reach the desktop service. Refresh to retry.')
      } finally {
        if (revision.current === current) setBusy(false)
      }
    },
    [project.id],
  )

  useEffect(() => {
    void request({ type: 'status' })
  }, [request])

  const canPublish =
    info?.git && info.origin && info.branch && info.head && project.kind === 'workspace'
  return (
    <div className="source-control">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-primary">
            {project.name}
          </p>
          <h1 className="text-2xl font-semibold">Source Control</h1>
        </div>
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => request({ type: 'status' })}
        >
          <RefreshCw />
          Refresh
        </Button>
      </div>
      {busy && <p role="status">Checking repository…</p>}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {message && !busy && (
        <p role="status" className="text-primary">
          {message}
        </p>
      )}
      {info?.warning && (
        <p className="flex items-center gap-2 text-amber-200">
          <CircleAlert className="size-4 shrink-0" />
          {info.warning}
        </p>
      )}
      {info?.git && (
        <>
          <section className="panel">
            <div className="bar">
              <GitBranch />
              <h2>{info.branch ?? 'Detached HEAD'}</h2>
              <code className="ml-auto text-xs text-muted-foreground">
                {info.head?.slice(0, 9) ?? 'No commits yet'}
              </code>
            </div>
            <div className="grid gap-2 p-4">
              <p>{info.origin ?? (info.hasOrigin ? 'Custom origin' : 'No origin connected')}</p>
              <p className="text-muted-foreground">
                Git LFS ·{' '}
                {!info.lfs
                  ? 'Not installed'
                  : info.lfsConfigured
                    ? 'Installed · sample asset rules detected'
                    : 'Installed · no sample asset rules detected'}
              </p>
              <details>
                <summary>Large asset setup</summary>
                <p className="mt-2 text-muted-foreground">
                  Install Git LFS before adding large Unreal files. From your game repository, run{' '}
                  <code>git lfs install --local</code>, review existing rules, then use{' '}
                  <code>git lfs track "*.uasset" "*.umap"</code>. Review and commit .gitattributes
                  before the assets. Tracking rules do not migrate existing history.
                </p>
              </details>
            </div>
          </section>
          <section className="panel">
            <div className="bar">
              <GitBranch />
              <h2>Branches</h2>
            </div>
            <p className="px-4 pt-3 text-xs text-muted-foreground">
              Compared with cached origin refs. Fetch in Git, then refresh to see newer remote
              changes.
            </p>
            <ul>
              {info.branches.map((b) => (
                <li key={b.name}>
                  <span className={b.name === info.branch ? 'text-primary' : ''}>{b.name}</span>
                  <span className="ml-auto capitalize">{b.state}</span>
                  {!!(b.ahead || b.behind) && (
                    <span>
                      ↑ {b.ahead} ↓ {b.behind}
                    </span>
                  )}
                  {info.origin && info.trackedBranches.includes(b.name) && (
                    <Button
                      variant="outline"
                      size="sm"
                      aria-label={'Open ' + b.name + ' on GitHub'}
                      disabled={busy}
                      onClick={() => request({ type: 'branch', branch: b.name })}
                    >
                      <ArrowUpRight />
                    </Button>
                  )}
                </li>
              ))}
              {!info.branches.length && <li>No branch refs yet.</li>}
            </ul>
          </section>
          <div className="source-columns">
            <section className="panel">
              <div className="bar">
                <FileStack />
                <h2>Working changes</h2>
              </div>
              <ul>
                {info.changes.map((change, i) => (
                  <li key={i}>
                    <code className="whitespace-pre text-primary">{change.status}</code>
                    {change.path}
                  </li>
                ))}
                {!info.changes.length && (
                  <li>
                    <Check className="size-4 text-primary" />
                    No pending changes
                  </li>
                )}
              </ul>
            </section>
            <section className="panel">
              <div className="bar">
                <GitCommitHorizontal />
                <h2>Recent commits</h2>
              </div>
              <ul>
                {info.commits.map((commit) => (
                  <li key={commit.hash}>
                    <div>
                      <p>{commit.subject}</p>
                      <code className="text-xs text-muted-foreground">
                        {commit.hash.slice(0, 8)} · {commit.date}
                      </code>
                    </div>
                  </li>
                ))}
                {!info.commits.length && <li>No commits yet.</li>}
              </ul>
            </section>
          </div>
        </>
      )}
      <section className="panel">
        <div className="bar">
          <h2>GitHub</h2>
          <Button
            size="sm"
            className="ml-auto"
            variant="outline"
            disabled={busy}
            onClick={() => request({ type: 'account' })}
          >
            Check account
          </Button>
        </div>
        <div className="grid gap-4 p-4">
          <p>
            {account
              ? 'Signed in as ' + account
              : 'Check your GitHub CLI sign-in before connecting.'}
          </p>
          {info?.origin && (
            <div className="flex flex-wrap items-center gap-3">
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => request({ type: 'open' })}
              >
                <ExternalLink />
                {info.origin}
              </Button>
              {canPublish && (
                <Button
                  size="sm"
                  disabled={busy || !!info.changes.length}
                  onClick={() =>
                    request({
                      type: 'push',
                      repo: info.origin!,
                      branch: info.branch!,
                      hash: info.head!,
                    })
                  }
                >
                  <CloudUpload />
                  Publish initial commit
                </Button>
              )}
            </div>
          )}
          {info?.git && (
            <>
              <p className="text-muted-foreground">
                Publishing requires a clean, unchanged Studio scaffold and an empty destination.
                Review any later commits in Git.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  aria-pressed={mode === 'connect'}
                  variant={mode === 'connect' ? 'default' : 'outline'}
                  onClick={() => setMode('connect')}
                >
                  Existing repository
                </Button>
                <Button
                  size="sm"
                  aria-pressed={mode === 'create'}
                  variant={mode === 'create' ? 'default' : 'outline'}
                  onClick={() => setMode('create')}
                >
                  New repository
                </Button>
              </div>
              {mode === 'connect' ? (
                <form
                  onSubmit={(event) => {
                    event.preventDefault()
                    void request({ type: 'connect', repo: repo.trim() })
                  }}
                >
                  <label>
                    GitHub URL or owner/repository
                    <input
                      required
                      value={repo}
                      onChange={(event) => setRepo(event.target.value)}
                      maxLength={240}
                      placeholder="owner/game"
                    />
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={busy || !repo.trim()}
                      onClick={() => request({ type: 'check', repo: repo.trim() })}
                    >
                      Test access
                    </Button>
                    <Button size="sm" disabled={busy || !repo.trim()}>
                      {info.hasOrigin ? 'Review replacement' : 'Connect'}
                    </Button>
                  </div>
                </form>
              ) : (
                <form
                  onSubmit={(event) => {
                    event.preventDefault()
                    void request({
                      type: 'create',
                      owner: owner.trim(),
                      name: name.trim(),
                      visibility: isPublic ? 'public' : 'private',
                    })
                  }}
                >
                  <div className="source-columns">
                    <label>
                      GitHub owner
                      <input
                        value={owner}
                        onChange={(event) => setOwner(event.target.value)}
                        required
                        maxLength={39}
                      />
                    </label>
                    <label>
                      Repository name
                      <input
                        value={name}
                        onChange={(event) => setName(event.target.value)}
                        required
                        maxLength={100}
                      />
                    </label>
                  </div>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={isPublic}
                      onChange={(event) => setPublic(event.target.checked)}
                    />
                    Make this repository public
                  </label>
                  <Button size="sm" className="justify-self-start" disabled={busy}>
                    Review {isPublic ? 'public' : 'private'} creation
                  </Button>
                </form>
              )}
            </>
          )}
        </div>
      </section>
    </div>
  )
}
