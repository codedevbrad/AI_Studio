import type { SkillReply } from '../../shared/skills'
import type { Project } from '../../shared/projects'
import { requireSkill, safeText, SkillError } from '../../shared/skill-validation.ts'
import type { ProjectDatabase } from '../projects/database'
import { importSkill, previewSkill, writeSkill } from './skill-files.ts'

export interface SkillDialogs {
  packageFile?(): Promise<string | null>
  confirmSkillFiles?(game: string, root: string, files: string[]): Promise<boolean>
}

export function needsWorkspace(action: unknown) {
  return (
    !!action &&
    typeof action === 'object' &&
    'type' in action &&
    (action.type === 'preview' || action.type === 'export')
  )
}

// Called inside the project service queue. Never accept filenames, file contents
// or destination roots from a renderer asking to approve a previously shown diff.
export async function skillRequest(
  db: ProjectDatabase,
  project: Project,
  action: unknown,
  dialogs: SkillDialogs,
): Promise<SkillReply> {
  const { id, root } = project
  requireSkill(action && typeof action === 'object' && 'type' in action, 'Invalid skill request.')
  if (action.type === 'import') {
    requireSkill(Object.keys(action).length === 1 && dialogs.packageFile, 'Choose a SKILL.md file.')
    const path = await dialogs.packageFile()
    const draft = path ? await importSkill(path) : undefined
    return {
      ok: true,
      snapshot: db.skills(id, { type: 'read' }),
      ...(draft ? { draft } : { cancelled: true }),
    }
  }
  if (action.type !== 'preview' && action.type !== 'export')
    return { ok: true, snapshot: db.skills(id, action) }

  requireSkill(root, 'Link a game folder first, or copy the handoff manually.')
  requireSkill(
    'employeeId' in action && Object.keys(action).length === (action.type === 'export' ? 3 : 2),
    'Choose an employee to preview.',
  )
  const employeeId = action.employeeId
  safeText(employeeId, 100)
  const snapshot = db.skills(id, { type: 'read' })
  const roster = db.team(id, { type: 'read' })
  requireSkill(
    roster.ok && roster.team.members.some((m) => m.employeeId === employeeId),
    'Choose a current project member.',
  )
  const preview = await previewSkill(root, snapshot, roster.team, employeeId, db.skillReceipts(id))
  if (action.type === 'preview') return { ok: true, snapshot, preview }
  requireSkill(
    'token' in action &&
      action.token === preview.token &&
      !preview.diffs.some((file) => file.conflict),
    'Files or instructions changed. Refresh the preview.',
  )
  const paths = preview.diffs.filter((file) => file.before !== file.after).map((file) => file.path)
  requireSkill(paths.length && dialogs.confirmSkillFiles, 'No changes to approve.')
  if (!(await dialogs.confirmSkillFiles(project.name, root, paths)))
    return { ok: true, snapshot, cancelled: true }
  requireSkill(
    db.active() === id &&
      db.get(id).root === root &&
      db.skills(id, { type: 'read' }).revision === snapshot.revision,
    'The game or team changed. Review a fresh preview.',
  )
  const hashes = await writeSkill(root, preview)
  db.recordSkillFiles(id, hashes)
  return { ok: true, snapshot }
}

export function skillFailure(error: unknown): SkillReply {
  return {
    ok: false,
    error:
      error instanceof SkillError
        ? error.message
        : 'Cannot access this configuration. Check the game folder, refresh and try again.',
  }
}
