import { useEffect, useRef, useState } from 'react'
import { CloudOff, GitFork, Link2, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { destination, sourceError } from './setup'
import type { SetupOptions } from './store'

export function SourceStep({
  options,
  update,
  imported,
}: {
  options: SetupOptions
  update: (change: Partial<SetupOptions>) => void
  imported: boolean
}) {
  const [notice, setNotice] = useState('')
  const [checking, setChecking] = useState(false)
  const request = useRef(0)
  const { remote, owner, visibility, repo, url, push, branch } = options
  useEffect(
    () => () => {
      request.current++
    },
    [],
  )
  async function verify(mode: 'account' | 'check') {
    const n = ++request.current
    setChecking(true)
    setNotice('')
    try {
      const reply = await window.studio.repository(
        '',
        mode === 'check' ? { type: 'check', repo: destination(options) } : { type: 'account' },
      )
      if (n !== request.current) return
      if (!reply.ok) {
        setNotice(reply.error)
        return
      }
      const { account, accountError } = reply.info
      if (account && !owner) update({ owner: account })
      setNotice(
        accountError ||
          (mode === 'check'
            ? reply.message || 'Repository access confirmed.'
            : account
              ? 'Signed in to GitHub as ' + account + '.'
              : 'Sign in to the GitHub CLI or choose Set up later.'),
      )
    } catch {
      if (n === request.current) setNotice('GitHub could not be reached. You can continue locally.')
    } finally {
      if (n === request.current) setChecking(false)
    }
  }
  return (
    <>
      <div className="project-modes" role="radiogroup" aria-label="GitHub destination">
        {(
          [
            ['later', 'Set up later', CloudOff],
            ['create', 'Create on GitHub', GitFork],
            ['connect', 'Connect existing', Link2],
          ] as const
        ).map(([value, label, Icon]) => (
          <label key={value}>
            <input
              className="sr-only"
              type="radio"
              name="remote"
              value={value}
              checked={remote === value}
              onChange={() => {
                request.current++
                setChecking(false)
                setNotice('')
                update({ remote: value, push: false, visibility: 'private' })
              }}
            />
            <span>
              <Icon />
              {label}
            </span>
          </label>
        ))}
      </div>
      {remote === 'create' && (
        <>
          <div className="setup-fields">
            <label className="project-field">
              GitHub owner
              <input
                id="setup-owner"
                readOnly={checking}
                required
                maxLength={39}
                placeholder="Use Check account or enter your GitHub username"
                autoComplete="off"
                value={owner}
                onChange={(e) => update({ owner: e.target.value })}
              />
            </label>
            <label className="project-field">
              Repository name
              <input
                id="setup-repo"
                required
                maxLength={100}
                value={repo}
                onChange={(e) => update({ repo: e.target.value })}
              />
            </label>
          </div>
          <div className="project-line text-sm" role="radiogroup" aria-label="Visibility">
            {(['private', 'public'] as const).map((value) => (
              <label key={value} className="setup-check capitalize">
                <input
                  type="radio"
                  value={value}
                  name="visibility"
                  checked={value === visibility}
                  onChange={() => update({ visibility: value })}
                />
                {value}
              </label>
            ))}
            {visibility === 'public' && (
              <span className="text-amber-200">
                Anyone can see a public repository and its published files.
              </span>
            )}
          </div>
        </>
      )}
      {remote === 'connect' && (
        <label className="project-field">
          GitHub repository
          <input
            type="text"
            id="setup-url"
            required
            autoComplete="off"
            placeholder="owner/name or https://github.com/owner/name"
            maxLength={220}
            value={url}
            onChange={(e) => {
              request.current++
              setChecking(false)
              setNotice('')
              update({ url: e.target.value })
            }}
          />
        </label>
      )}
      {remote !== 'later' && (
        <div className="project-line">
          <span className="text-sm text-muted-foreground" role="status">
            {checking ? 'Checking GitHub…' : notice}
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={checking || (remote === 'connect' && !!sourceError(options))}
            onClick={() => void verify(remote === 'connect' ? 'check' : 'account')}
          >
            <RefreshCw />
            {remote === 'connect' ? 'Check access' : 'Check account'}
          </Button>
        </div>
      )}
      {imported ? (
        <p className="setup-note">
          Existing branches and commits stay in place. If the imported game has no repository,
          initialize Git separately after linking.
        </p>
      ) : (
        <>
          <label className="project-field">
            Initial workspace branch
            <input
              id="setup-branch"
              value={branch}
              required
              maxLength={80}
              onChange={(e) => update({ branch: e.target.value })}
            />
          </label>
          {remote !== 'later' && (
            <label className="setup-check">
              <input
                type="checkbox"
                checked={push}
                onChange={(e) => update({ push: e.target.checked })}
              />
              Offer to publish the first scaffold commit after connecting
            </label>
          )}
        </>
      )}
      <p className="setup-note">
        {remote === 'later'
          ? 'This leaves any existing GitHub connection unchanged. You can set one up in Source Control.'
          : 'After local setup, review the GitHub destination and confirm each external action separately.'}
      </p>
    </>
  )
}
