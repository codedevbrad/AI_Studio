import { useEffect, useRef, useState } from 'react'
import { Copy, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useDraft } from '@/app/drafts'
import type { Metadata } from '../../../../shared/inspiration'
import { formats } from '../../../../shared/inspiration-brief'
import { ReferenceFields } from './AddMedia'
import type { InspirationState } from './useInspiration'

export function Generate({ state, initial, close }: {
  state: InspirationState
  initial: Metadata
  close: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [info, setInfo] = useState(initial)
  const [format, setFormat] = useState('Image')
  const [failed, setFailed] = useState(false)
  const dirty = !!(info.prompt || info.title)
  const clear = useDraft(dirty)
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  function cancel() {
    if (!state.busy && (!dirty || window.confirm('Discard this creative brief?'))) close()
  }
  return (
    <dialog className="panel m-auto max-h-[90vh] w-[640px] max-w-[94vw] bg-card text-foreground backdrop:bg-black/70"
      aria-label="Generate with Codex" ref={dialog} onCancel={e => { e.preventDefault(); cancel() }}>
      <form className="ins-form" onSubmit={async e => {
        e.preventDefault()
        if (await state.run({ type: 'brief', metadata: info, format })) {
          clear()
          close()
        } else setFailed(true)
      }}>
        <h2 className="flex items-center gap-2 text-lg font-semibold"><Sparkles size={18} className="text-primary" /> Generate with Codex</h2>
        <p className="text-sm text-muted-foreground">Copy this brief into an active Codex chat. When Codex saves the finished file to Inspiration it appears here automatically.</p>
        <div className="ins-fields">
          <label>Title<input required maxLength={160} value={info.title} onChange={e => setInfo({ ...info, title: e.target.value })} /></label>
          <label>Output<select value={format} onChange={e => setFormat(e.target.value)}>
            {formats.map(value => <option key={value}>{value}</option>)}
          </select></label>
        </div>
        <ReferenceFields value={info} change={setInfo} collections={state.library?.collections ?? []} />
        <label>Creative brief<textarea rows={5} required maxLength={8000} value={info.prompt}
          placeholder="Describe the subject, mood, framing and motion…" onChange={e => setInfo({ ...info, prompt: e.target.value })} /></label>
        {failed && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" disabled={state.busy} onClick={cancel}>Cancel</Button>
          <Button type="submit" disabled={state.busy || !info.title.trim() || !info.prompt.trim()}><Copy /> Copy brief for Codex</Button>
        </div>
      </form>
    </dialog>
  )
}
