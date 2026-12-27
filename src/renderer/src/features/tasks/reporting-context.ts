import type { Project } from '../../../../shared/projects'
import type { Task } from '../../../../shared/tasks'

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/

// Share only Studio-generated identifiers. Names, paths and free text can
// contain confidential data or instructions from an imported document.
export function reportingContext(
  project: Pick<Project, 'id' | 'kind' | 'root' | 'archived'>,
  task: Pick<Task, 'id' | 'assignment'>,
): string | null {
  if (project.kind !== 'workspace' || !project.root || project.archived) return null
  if (!uuid.test(project.id) || !uuid.test(task.id)) return null
  const lines = ['AI Studio reporting context', 'projectId = ' + project.id, 'taskId = ' + task.id]
  if (task.assignment) {
    const { ownerId, skills } = task.assignment
    if (!uuid.test(ownerId)) return null
    lines.push('Assigned owner employeeId = ' + ownerId)
    if (skills.length) lines.push('Assigned skill options (usage unconfirmed)')
    for (const { id, version } of skills) {
      if (!uuid.test(id) && !(id.length <= 69 && /^core-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id))) return null
      if (!Number.isSafeInteger(version) || version < 1) return null
      lines.push(id + ' v' + version)
    }
  }
  return lines.join('\n')
}
