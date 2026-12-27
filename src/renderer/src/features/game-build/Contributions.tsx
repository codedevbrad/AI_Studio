import { useEffect, useState } from 'react'
import { FileDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { BuildSnapshot } from '../../../../shared/game-build'
import type { RepositoryInfo } from '../../../../shared/repositories'
import type { Employee } from '../../../../shared/team'

export interface Evidence {
  employeeId: string | null
  commit: string | null
}

export function ContributionFields({
  id,
  value,
  onChange,
}: {
  id: string
  value: Evidence
  onChange: (evidence: Evidence) => void
}) {
  const [members, setMembers] = useState<Employee[]>()
  const [commits, setCommits] = useState<RepositoryInfo['commits']>()
  useEffect(() => {
    let current = true
    void window.studio
      .team(id, { type: 'read' })
      .then((reply) => {
        if (!current) return
        if (!reply.ok) return setMembers([])
        const ids = new Set(reply.team.members.map((m) => m.employeeId))
        setMembers(reply.team.employees.filter((e) => !e.archived && ids.has(e.id)))
      })
      .catch(() => {
        if (current) setMembers([])
      })
    void window.studio
      .repository(id, { type: 'status' })
      .then((reply) => {
        if (current) setCommits(reply.ok ? reply.info.commits : [])
      })
      .catch(() => {
        if (current) setCommits([])
      })
    return () => {
      current = false
    }
  }, [id])
  return (
    <>
      <label>
        Employee credit (optional)
        <select
          id="revision-employee"
          value={value.employeeId ?? ''}
          onChange={(e) => onChange({ ...value, employeeId: e.target.value || null })}
        >
          <option value="">
            {!members
              ? 'Reading team…'
              : members.length
                ? 'Unattributed'
                : 'No project members available'}
          </option>
          {members?.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name} · {e.role}
            </option>
          ))}
        </select>
      </label>
      <label>
        Recent game commit (optional)
        <select
          id="revision-commit"
          value={value.commit ?? ''}
          onChange={(e) => onChange({ ...value, commit: e.target.value || null })}
        >
          <option value="">
            {!commits
              ? 'Reading local Git…'
              : commits.length
                ? 'No commit'
                : 'No local history available'}
          </option>
          {commits?.map((c) => (
            <option key={c.hash} value={c.hash}>
              {c.hash.slice(0, 9)} · {c.subject}
            </option>
          ))}
        </select>
      </label>
      <small>
        Employee credit is reported manually. Git checks the last ten commits on the current branch.
        Neither proves a playtest passed.
      </small>
    </>
  )
}

export function HandoffButton({ build, connected }: { build: BuildSnapshot; connected: boolean }) {
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  async function write() {
    setBusy(true)
    setNote('')
    try {
      const reply = await window.studio.gameFiles(build.projectId, {
        type: 'export',
        version: build.version,
      })
      if (!reply.ok) setNote(reply.error)
      else if (reply.type === 'export')
        setNote(reply.path ? 'Saved ' + reply.path : 'Export cancelled.')
    } catch {
      setNote('Could not export this handoff.')
    } finally {
      setBusy(false)
    }
  }
  if (!connected) return null
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-3">
      {note && (
        <small role="status" data-export-note>
          {note}
        </small>
      )}
      <Button
        size="sm"
        variant="outline"
        disabled={busy}
        data-export-build
        onClick={() => void write()}
      >
        <FileDown /> {busy ? 'Exporting…' : 'Export handoff'}
      </Button>
    </div>
  )
}
