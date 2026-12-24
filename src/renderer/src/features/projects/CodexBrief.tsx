import { useState } from 'react'
import { Copy } from 'lucide-react'
import { Button } from '@/components/ui/button'

export function CodexBrief({ name }: { name: string }) {
  const [notice, setNotice] = useState('')
  const prompt =
    'Help me design a roadmap for ' +
    (name.trim() ? JSON.stringify(name.trim()) : 'this game') +
    '. If a workspace exists, review its AGENTS.md and Documentation/Roadmap. Ask about the core loop, scope, Unreal version and constraints. Propose phases with goals, dependencies, deliverables, branch names and verifiable exit checks. Wait for approval before editing any files.'
  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt)
      setNotice('Copied')
    } catch {
      setNotice('Select the text and copy it manually.')
    }
  }
  return (
    <div className="grid gap-2">
      <div className="project-line">
        <strong className="text-sm">Planning prompt</strong>
        <span className="ml-auto text-xs text-muted-foreground" role="status">
          {notice}
        </span>
        <Button type="button" size="sm" variant="outline" onClick={() => void copy()}>
          <Copy />
          Copy
        </Button>
      </div>
      <label className="project-field">
        <span className="sr-only">Codex planning prompt</span>
        <textarea readOnly rows={4} value={prompt} onFocus={(event) => event.target.select()} />
      </label>
      <p className="setup-note">
        Paste this into Codex to plan, using the game folder when available. No agent starts
        automatically.
      </p>
    </div>
  )
}
