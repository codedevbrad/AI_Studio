import { Button } from '@/components/ui/button'
import type { AgentIdentity, effectiveSkills } from '../../../../shared/skills'
import type { TaskSkill } from '../../../../shared/tasks'

interface Props {
  available: ReturnType<typeof effectiveSkills>
  identity: AgentIdentity | undefined
  selected: string[]
  previous: TaskSkill[]
  onChange: (selected: string[]) => void
}

export function TaskSkills({ available, identity, selected, previous, onChange }: Props) {
  const removed = previous.filter(
    (old) => selected.includes(old.id) && !available.some(({ skill }) => skill.id === old.id),
  )
  return (
    <section className="task-skills" aria-label="Owner skills and instructions">
      {identity && (identity.instructions || identity.conventions) && (
        <details>
          <summary>Employee instructions and game conventions</summary>
          {identity.instructions && <p className="gb-text">{identity.instructions}</p>}
          {identity.conventions && (
            <>
              <strong>Game conventions</strong>
              <p className="gb-text">{identity.conventions}</p>
            </>
          )}
        </details>
      )}
      <h3>
        Skills for this task <small>· {selected.length}/20</small>
      </h3>
      <small>
        {available.length
          ? 'Optional. Select the workflows to include. Each selection records the version shown.'
          : 'No reusable skills available for this owner. You can assign the task without skills.'}
      </small>
      {removed.map((old) => (
        <div key={old.id} className="gb-between">
          <p className="text-amber-200">{old.name} is unavailable. Remove it to continue.</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onChange(selected.filter((id) => id !== old.id))}
          >
            Remove skill
          </Button>
        </div>
      ))}
      {available.map(({ skill, version, source, override }) => {
        const checked = selected.includes(skill.id)
        const old = previous.find((entry) => entry.id === skill.id)
        return (
          <div className="task-skill" key={skill.id}>
            <label>
              <input
                type="checkbox"
                data-task-skill={skill.id}
                checked={checked}
                disabled={!checked && selected.length >= 20}
                onChange={() =>
                  onChange(
                    checked ? selected.filter((id) => id !== skill.id) : [...selected, skill.id],
                  )
                }
              />
              <span>
                {version.name} · v{version.version}
              </span>
              <small>
                {skill.specialist ? 'Specialist · ' : ''}
                {source}
              </small>
            </label>
            {checked && old && old.version !== version.version && (
              <p className="text-sm text-amber-200">
                Saving will replace v{old.version} with v{version.version}.
              </p>
            )}
            <p>{version.description}</p>
            {override && (
              <p className="gb-text" data-game-instructions>
                <strong>Game instructions</strong> · {override}
              </p>
            )}
            <details>
              <summary>Skill instructions</summary>
              <p className="gb-text">{version.instructions}</p>
            </details>
          </div>
        )
      })}
    </section>
  )
}
