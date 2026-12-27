import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { sameGameFile, type GameFile } from '../../../../shared/game-files'
import type { BuildSnapshot } from '../../../../shared/game-build'
import { projectURL } from '@/features/projects/common'
import { Revisions } from './Revisions'

export function recordURL(id: string, revision: number) {
  return projectURL(id) + '/game-build?tab=timeline&revision=' + revision
}

export function logicFiles(files: GameFile[]) {
  return files.filter(
    (f) =>
      f.kind === 'logic' || (f.kind === 'asset' && /(^|\/)(BP|WBP|BT|BPI|BB|ABP)_/i.test(f.path)),
  )
}

function SourceText({ id, path }: { id: string; path: string }) {
  const [text, setText] = useState<string>()
  const [error, setError] = useState('')
  useEffect(() => {
    let current = true
    void window.studio
      .gameFiles(id, { type: 'text', path })
      .then((reply) => {
        if (!current) return
        if (!reply.ok) setError(reply.error)
        else if (reply.type === 'text') setText(reply.text)
        else setError('Unexpected response. Refresh Game Files.')
      })
      .catch(() => {
        if (current) setError('Unable to read the file. Refresh and retry.')
      })
    return () => {
      current = false
    }
  }, [id, path])
  if (error)
    return (
      <p role="alert" className="text-amber-200">
        {error}
      </p>
    )
  if (text === undefined) return <p role="status">Loading file…</p>
  return (
    <pre data-file-text className="gf-source">
      {text || 'Empty file'}
    </pre>
  )
}

export function Explanation({ file, build }: { file: GameFile; build: BuildSnapshot }) {
  const recorded = build.revisions.filter((r) => r.paths.some((p) => sameGameFile(p, file.path)))
  const related = build.links.filter((l) => sameGameFile(l.path, file.path)).map((l) => l.featureId)
  const context = build.features.filter((f) => related.includes(f.id) && f.description)
  return (
    <>
      {file.text && (
        <section className="gb-panel gb-stack">
          <h3>File contents</h3>
          <SourceText id={build.projectId} path={file.path} />
        </section>
      )}
      <section className="gb-panel gb-stack">
        <h3>Decisions about this file</h3>
        {recorded.length ? (
          recorded.map((r) => (
            <Link
              key={r.number}
              className="gf-card"
              data-file-revision={r.number}
              to={recordURL(build.projectId, r.number)}
            >
              <strong>{r.title}</strong>
              <span className="gb-text">{r.reason}</span>
              <small>
                {r.featureTitle} · {r.employeeName ?? 'Unattributed'} ·{' '}
                {new Date(r.createdAt).toLocaleDateString()}
              </small>
            </Link>
          ))
        ) : (
          <small>
            No decision recorded for this file. Include it in a feature revision to document a
            choice.
          </small>
        )}
        {!!context.length && <h3>Feature notes</h3>}
        {context.map((f) => (
          <div key={f.id}>
            <strong>{f.title}</strong>
            <p className="gb-text">{f.description}</p>
          </div>
        ))}
        {(file.kind === 'asset' || file.kind === 'level') && (
          <small>
            Open the original package in Unreal to inspect its actual graphs, dependencies and
            behaviour.
          </small>
        )}
      </section>
    </>
  )
}

export function Decisions({ build, open }: { build: BuildSnapshot; open: (n: number) => void }) {
  return (
    <div className="gb-stack" data-decisions>
      <h2>Decision history</h2>
      <small>
        {build.revisions.length} recorded choices · Open a decision to see verification and files.
      </small>
      <Revisions records={build.revisions} decisions openRevision={open} />
    </div>
  )
}
