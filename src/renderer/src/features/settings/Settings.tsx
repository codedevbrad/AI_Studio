import { AgentProviders } from './AgentProviders'
import { Storage } from './Storage'
import { defaults, usePreferences } from '@/app/preferences'
import { Button } from '@/components/ui/button'
import { Runtime } from './Runtime'

export function Settings() {
  const prefs = usePreferences()
  return (
    <div className="mx-auto grid w-full max-w-2xl gap-5 px-6 py-8">
      <h1 className="text-3xl font-semibold">Settings</h1>
      <section className="panel divide-y px-6">
        <div className="flex items-center justify-between gap-4 py-4">
          <div>
            <h2 className="text-lg font-semibold">Workspace</h2>
            <p className="text-sm text-muted-foreground">Changes last until you close the app.</p>
          </div>
          <Button size="sm" variant="outline" onClick={() => prefs.update(defaults)}>
            Reset layout
          </Button>
        </div>
        {(
          [
            ['feed', 'Show studio feed'],
            ['checklist', 'Show playtest checklist'],
            ['motion', 'Reduce motion'],
          ] as const
        ).map(([key, label]) => (
          <label key={key} className="flex cursor-pointer justify-between py-3 text-sm">
            {label}
            <input
              type="checkbox"
              checked={prefs[key]}
              onChange={() => prefs.update({ [key]: !prefs[key] })}
            />
          </label>
        ))}
      </section>
      <AgentProviders />
      <Storage/>
      <Runtime />
    </div>
  )
}
