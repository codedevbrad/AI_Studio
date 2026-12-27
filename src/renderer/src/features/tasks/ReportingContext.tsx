import { useState } from 'react'
import { Copy } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { Project } from '../../../../shared/projects'
import type { Task } from '../../../../shared/tasks'
import { reportingContext } from './reporting-context'

export function ReportingContext({ project, task }: { project: Project; task: Task }) {
  const text = reportingContext(project, task)
  return text && <CopyContext key={text} text={text} />
}

function CopyContext({ text }: { text: string }) {
  const [state, setState] = useState<'ready' | 'copied' | 'manual'>('ready')
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setState('copied')
    } catch {
      setState('manual')
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        data-copy-reporting-context
        title="Copy game and task IDs with any assigned owner and skill versions"
        onClick={() => void copy()}
      >
        <Copy aria-hidden="true" /> Copy reporting context
      </Button>
      <small role="status">
        {state === 'copied' && 'Reporting context copied.'}
        {state === 'manual' && 'Select the text below and copy it manually.'}
      </small>
      {state === 'manual' && (
        <textarea
          className="w-full rounded-md border bg-background p-2 text-sm"
          aria-label="Reporting context"
          readOnly
          rows={5}
          value={text}
          onFocus={(event) => event.target.select()}
        />
      )}
    </div>
  )
}
