import { useState } from 'react'
import { DatabaseBackup, FolderOpen } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useLibrary } from '@/features/projects/store'
import { Feedback } from '@/features/projects/common'

export function Storage() {
  const { gamesRoot, databaseFile, loaded, busy, run } = useLibrary()
  const [saved, setSaved] = useState(false)
  return (
    <section className="panel grid gap-4 p-6">
      <h2 className="text-lg font-semibold">Project storage</h2>
      <Feedback />
      {loaded && (
        <>
          <div className="grid gap-2">
            <p className="text-sm text-muted-foreground">
              New game workspaces are created here. Changing this location leaves existing games in
              place.
            </p>
            <code className="rounded-md bg-background p-3 text-sm wrap-anywhere">{gamesRoot}</code>
            <div className="flex gap-3">
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => void run({ type: 'pickRoot' })}
              >
                <FolderOpen />
                Choose folder
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => void run({ type: 'resetRoot' })}
              >
                Use default
              </Button>
            </div>
          </div>
          <div className="grid justify-items-start gap-2 border-t pt-4">
            <p className="text-sm text-muted-foreground">
              Back up the SQLite library, folder links and covers to a new file. Keep separate backups of
              game files and Git history.
            </p>
            <code className="text-xs select-text wrap-anywhere text-muted-foreground">
              {databaseFile}
            </code>
            <Button
              variant="outline"
              disabled={busy}
              onClick={async () => {
                setSaved(false)
                setSaved(await run({ type: 'backup' }))
              }}
            >
              <DatabaseBackup />
              Back up library
            </Button>
            {saved && (
              <p role="status" className="text-sm text-primary">
                Library backup saved.
              </p>
            )}
          </div>
        </>
      )}
    </section>
  )
}
