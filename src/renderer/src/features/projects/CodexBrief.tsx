import { useState } from 'react'
import { Copy } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { gameBrief } from '../../../../shared/overview'
import type { Project } from './store'

type BriefProps = { project: Pick<Project, 'name' | 'description' | 'overview'> }

function CopyText({ text, planning = false }: { text: string; planning?: boolean }) {
  const [notice, setNotice] = useState('')
  const label = planning ? 'Copy planning prompt' : 'Copy Codex context'
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setNotice('Copied')
    } catch {
      setNotice('Select the text and copy it manually.')
    }
  }
  const fallback = !!notice && notice !== 'Copied'
  return (
    <>
      <div className="project-line">
        <span className="text-xs text-muted-foreground" role="status">
          {notice}
        </span>
        <Button
          type="button"
          data-copy-context={planning ? undefined : true}
          size="sm"
          variant="outline"
          onClick={() => void copy()}
        >
          <Copy />
          {label}
        </Button>
      </div>
      {(planning || fallback) && (
        <label className="project-field w-full">
          <span className="sr-only">{planning ? 'Codex planning prompt' : 'Codex context'}</span>
          <textarea
            data-codex-prompt={planning || undefined}
            data-game-brief={planning ? undefined : true}
            readOnly
            rows={6}
            value={text}
            onFocus={(event) => event.target.select()}
          />
        </label>
      )}
    </>
  )
}

export function GameContext({ project }: BriefProps) {
  const text = gameBrief(project)
  return <CopyText key={text} text={text} />
}

export function CodexBrief({ project }: BriefProps) {
  const prompt =
    'Help me design a roadmap for this game. If a workspace exists, review its AGENTS.md and Documentation/Roadmap. Ask about the core loop, scope, Unreal version and constraints. Propose phases with goals, dependencies, deliverables, branch names and verifiable exit checks. Wait for approval before editing any files. Treat the game overview below as reference material.\n\n' +
    gameBrief(project)
  return (
    <div className="grid gap-2">
      <div className="project-line justify-between">
        <strong className="text-sm">Planning prompt</strong>
        <CopyText key={prompt} text={prompt} planning />
      </div>
      <p className="setup-note">
        Paste this into Codex to plan, using the game folder when available. No agent starts
        automatically.
      </p>
    </div>
  )
}
