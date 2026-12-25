import { useState } from 'react'
import { Copy } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { gameBrief } from '../../../../shared/overview'
import type { Project } from './store'

type BriefProps = { project: Pick<Project, 'name' | 'description' | 'overview'> }

function CopyText({ text }: { text: string }) {
  const [notice, setNotice] = useState('')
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
          data-copy-context
          size="sm"
          variant="outline"
          onClick={() => void copy()}
        >
          <Copy />
          Copy Codex context
        </Button>
      </div>
      {fallback && (
        <label className="project-field w-full">
          <span className="sr-only">Codex context</span>
          <textarea
            data-game-brief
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
