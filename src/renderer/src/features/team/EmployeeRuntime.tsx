import { useState, useEffect, useCallback } from 'react'
import { Button } from '@/components/ui/button'
import {
  defaultRuntime,
  runtimeTools,
  type RuntimeProfile,
  type RuntimeAction,
  type RuntimePreferences,
} from '../../../../shared/agent-runtime'
import { isModelId, type ProviderState } from '../../../../shared/orchestration'

type Props = { projectId: string; employeeId: string }
export function EmployeeRuntime({ projectId, employeeId }: Props) {
  const [profile, setProfile] = useState<RuntimeProfile>()
  const [studio, setStudio] = useState<ProviderState>()
  const [draft, setDraft] = useState(defaultRuntime)
  const [pending, setPending] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const request = useCallback(
    async (action: RuntimeAction) => {
      setError('')
      setPending(true)
      setNotice('')
      try {
        const [reply, provider] = await Promise.all([
          window.studio.employeeRuntime(projectId, action),
          window.studio.provider({ type: 'read' }),
        ])
        setStudio(provider.ok ? provider.state : undefined)
        if (!reply.ok) {
          setError(reply.error)
          return
        }
        setProfile(reply.profile)
        setDraft(reply.profile.preferences)
        if (action.type !== 'read')
          setNotice(
            action.type === 'reset'
              ? 'Studio defaults restored.'
              : 'Preferences saved across games.',
          )
      } catch {
        setError('Could not load preferences. Reload to check the saved values.')
      } finally {
        setPending(false)
      }
    },
    [projectId],
  )
  useEffect(() => {
    void request({ type: 'read', employeeId })
  }, [request, employeeId])
  function change(patch: Partial<RuntimePreferences>) {
    setDraft({ ...draft, ...patch })
    setNotice('')
  }
  const dirty = profile && JSON.stringify(profile.preferences) !== JSON.stringify(draft)
  const disabled = !studio || studio.mode === 'disabled' || draft.provider === 'disabled'
  const manual = studio?.mode === 'manual' || draft.provider === 'manual'
  const available = studio?.last?.status === 'ready' ? studio.last.models : []
  const invalid = !!draft.model && !isModelId(draft.model)
  const minutesOK = Number.isInteger(draft.minutes) && draft.minutes >= 1 && draft.minutes <= 120
  return (
    <details
      className="skill-stack rounded-md border p-3"
      data-employee-runtime={profile?.revision}
    >
      <summary className="cursor-pointer text-sm font-semibold">
        Runtime preferences · {profile?.custom ? 'Custom' : 'Studio defaults'}
      </summary>
      <p className="skill-muted">
        Applies to this employee in every game. Project instructions stay separate.
      </p>
      {error && (
        <div role="alert">
          {error}{' '}
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={pending}
            onClick={() => void request({ type: 'read', employeeId })}
          >
            Reload saved values
          </Button>
        </div>
      )}
      {profile && (
        <>
          <fieldset disabled={pending} className="grid min-w-0 gap-3">
            <label>
              Preferred provider
              <select
                id="employee-provider"
                value={draft.provider}
                onChange={(e) =>
                  change({ provider: e.target.value as RuntimePreferences['provider'] })
                }
              >
                <option value="inherit">Follow studio</option>
                <option value="manual">Manual handoff</option>
                <option value="codex">Codex</option>
                <option value="disabled">Disabled</option>
              </select>
            </label>
            <label>
              Model ID
              <input
                id="employee-model"
                list="connected-models"
                value={draft.model}
                placeholder="Provider default"
                maxLength={80}
                spellCheck={false}
                aria-invalid={invalid}
                onChange={(e) => change({ model: e.target.value })}
              />
              <datalist id="connected-models">
                {available.map((model) => (
                  <option key={model} value={model} />
                ))}
              </datalist>
              {invalid ? (
                <small role="alert">Enter a supported model ID or clear the field.</small>
              ) : draft.model && !available.includes(draft.model) ? (
                <small>Model availability unverified.</small>
              ) : null}
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label>
                Reasoning
                <select
                  id="employee-effort"
                  value={draft.effort}
                  onChange={(e) =>
                    change({ effort: e.target.value as RuntimePreferences['effort'] })
                  }
                >
                  <option value="default">Default</option>
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="xhigh">Extra high</option>
                </select>
              </label>
              <label>
                Minutes · 1–120
                <input
                  id="employee-minutes"
                  type="number"
                  min={1}
                  max={120}
                  step={1}
                  aria-invalid={!minutesOK}
                  value={Number.isNaN(draft.minutes) ? '' : draft.minutes}
                  onChange={(e) => change({ minutes: e.target.valueAsNumber })}
                />
              </label>
            </div>
            <label>
              Workspace
              <select
                id="employee-scope"
                value={draft.scope}
                onChange={(e) => change({ scope: e.target.value as RuntimePreferences['scope'] })}
              >
                <option value="read-only">Read only</option>
                <option value="staged">Isolated staging</option>
              </select>
            </label>
            <label>
              Approval required
              <select
                value={draft.approval}
                onChange={(e) =>
                  change({ approval: e.target.value as RuntimePreferences['approval'] })
                }
              >
                <option value="always">Before each run</option>
                <option value="per-action">Before each run and action</option>
              </select>
            </label>
            <fieldset>
              <legend className="mb-2 text-sm font-semibold">Requested tools</legend>
              <div className="grid grid-cols-[repeat(auto-fit,minmax(135px,1fr))] gap-2">
                {runtimeTools.map((tool) => (
                  <label className="skill-line text-xs" key={tool}>
                    <input
                      type="checkbox"
                      data-tool={tool}
                      checked={draft.tools.includes(tool)}
                      onChange={(e) =>
                        change({
                          tools: e.target.checked
                            ? [...draft.tools, tool]
                            : draft.tools.filter((t) => t !== tool),
                        })
                      }
                    />
                    {tool}
                  </label>
                ))}
              </div>
            </fieldset>
          </fieldset>
          <div
            className="rounded-md bg-background p-3 text-xs leading-5"
            data-effective-mode={disabled ? 'disabled' : 'manual'}
          >
            <strong>
              {disabled
                ? 'Handoff disabled'
                : manual
                  ? 'Manual handoff only'
                  : 'Codex preferred · live review requires confirmation'}
            </strong>
            <p>
              Studio mode · {studio?.mode ?? 'Unavailable'}. Automatic runs are off. No tool or file
              access is granted.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              type="button"
              data-runtime-save
              disabled={pending || !dirty || invalid || !minutesOK}
              onClick={() =>
                void request({
                  type: 'save',
                  employeeId,
                  revision: profile.revision,
                  preferences: draft,
                })
              }
            >
              Save preferences
            </Button>
            <Button
              size="sm"
              type="button"
              variant="outline"
              data-runtime-reset
              disabled={pending || (!profile.custom && !dirty)}
              onClick={() =>
                void request({ type: 'reset', employeeId, revision: profile.revision })
              }
            >
              Reset defaults
            </Button>
          </div>
          {notice && <p role="status">{notice}</p>}
        </>
      )}
    </details>
  )
}
