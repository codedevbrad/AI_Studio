import { FolderOpen, HardDrive, ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useInspiration, type InspirationState } from './useInspiration'

export function LibraryFeedback({ state }: { state: InspirationState }) {
  if (state.error) return <div className="flex flex-wrap items-center gap-2 text-sm text-destructive" role="alert">
    {state.error}
    <Button size="sm" variant="outline" onClick={() => state.run({ type: 'read' })}>Refresh</Button>
  </div>
  if (!state.busy && !state.message && state.library) return null
  return <p role="status" className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
    {state.busy ? 'Working on your library…' : state.message || 'Loading library…'}
  </p>
}

export function LibraryStorage() {
  const state = useInspiration()
  const { library, busy, run } = state
  const bytes = library?.items.reduce((n, i) => n + i.bytes, 0) ?? 0
  return (
    <section className="panel grid min-w-0 gap-3 px-5 py-4" data-ins-storage>
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <HardDrive size={18} className="text-primary" /> Inspiration storage
      </h2>
      {library && <>
        <div className="grid gap-1 text-sm">
          <strong>{library.items.length} references · {(bytes / 1048576).toLocaleString(undefined, { maximumFractionDigits: 2 })} MiB</strong>
          <span className="select-text break-all text-muted-foreground">{library.root}</span>
        </div>
        <fieldset disabled={busy} className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => run({ type: 'open' })}><FolderOpen /> Open folder</Button>
          <Button size="sm" variant="outline" onClick={() => run({ type: 'verify' })}><ShieldCheck /> Verify files</Button>
          <Button size="sm" variant="outline" onClick={() => run({ type: 'move' })}>Change folder</Button>
        </fieldset>
        <p className="text-sm text-muted-foreground">Choose an empty folder outside the app. Moving verifies each copy and keeps the originals in the old folder.</p>
        <div className="border-t pt-3 text-sm font-semibold">Manual backups</div>
        <p className="text-sm text-muted-foreground">Save a complete copy of references and metadata to an empty folder on another drive. Restore replaces the active catalogue.</p>
        <fieldset disabled={busy} className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => run({ type: 'backup' })}>Back up library</Button>
          <Button size="sm" variant="outline" onClick={() => run({ type: 'restore' })}>Restore from backup</Button>
        </fieldset>
      </>}
      <LibraryFeedback state={state} />
    </section>
  )
}
