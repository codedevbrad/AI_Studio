import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, onTestFinished, vi } from 'vitest'
import { ProjectService } from '../src/main/projects/service'
import { effectiveSkills, skillBrief, type SkillReply } from '../src/shared/skills'
import { skillTemplates } from '../src/shared/skill-templates'
import { validateDraft, validateIdentity } from '../src/shared/skill-validation'
import { fixture, profile } from './team-fixture'

function checked(reply: SkillReply) {
  if (!reply.ok) throw Error(reply.error)
  return reply
}

async function game() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'skill-approval-')))
  const { db, createGame, write, read } = fixture()
  const id = await createGame('Hollow Keep')
  const employeeId = write({ type: 'create', join: true, profile }).members[0]!.employeeId
  const descriptor = join(root, 'Keep.uproject')
  writeFileSync(descriptor, '{"FileVersion":3}')
  db.update({ ...db.get(id), kind: 'import', root, descriptor })
  const cancel = async () => null
  const approve = vi.fn(async () => false)
  const picker = vi.fn(async (): Promise<string | null> => null)
  const service = new ProjectService(
    db,
    {
      folder: cancel,
      descriptor: cancel,
      artwork: cancel,
      backup: cancel,
      packageFile: picker,
      confirmSkillFiles: approve,
    },
    () => {},
  )
  onTestFinished(async () => {
    await service.close()
    rmSync(root, { recursive: true, force: true })
  })
  const send = (action: unknown) => service.skills(id, action)
  const snapshot = () => db.skills(id, { type: 'read' })
  const { revision, skills } = snapshot()
  const skillId = skills.find((s) => s.versions[0]?.name === 'environment-art')!.id
  checked(await send({ type: 'assign', employeeId, skillId, assigned: true, revision }))
  return {
    root,
    descriptor,
    db,
    service,
    id,
    send,
    employeeId,
    skillId,
    snapshot,
    picker,
    approve,
    read,
  }
}

it('requires a current member, exact payload and native approval for a reviewed diff', async () => {
  const { employeeId, root, send, approve, db, id } = await game()
  const request = { type: 'preview', employeeId }
  expect((await send({ ...request, root })).ok).toBe(false)
  expect((await send({ ...request, employeeId: 'missing' })).ok).toBe(false)
  const preview = checked(await send(request)).preview!
  expect(preview.diffs).toHaveLength(2)
  const path = join(root, '.agents', 'skills', 'environment-art', 'SKILL.md')
  const action = { type: 'export', employeeId, token: preview.token }
  expect((await send({ ...action, token: 'obsolete' })).ok).toBe(false)
  expect((await send({ ...action, diffs: [] })).ok).toBe(false)
  expect(approve).not.toHaveBeenCalled()
  expect(checked(await send(action)).cancelled).toBe(true)
  expect(existsSync(path)).toBe(false)
  expect(db.skillReceipts(id)).toEqual({})
  approve.mockResolvedValue(true)
  checked(await send(action))
  expect(readFileSync(path, 'utf8')).toContain('environment-art')
  expect(Object.keys(db.skillReceipts(id))).toHaveLength(2)
  const latest = checked(await send(request)).preview!
  expect(latest.diffs.every((f) => !f.conflict && f.before === f.after)).toBe(true)
  writeFileSync(path, 'Changed outside Studio')
  expect((await send({ ...action, token: latest.token })).ok).toBe(false)
  const conflict = checked(await send(request)).preview!
  expect(conflict.diffs.some((f) => f.conflict)).toBe(true)
  expect((await send({ ...action, token: conflict.token })).ok).toBe(false)
  expect(readFileSync(path, 'utf8')).toBe('Changed outside Studio')
  expect(approve).toHaveBeenCalledTimes(2)
})

it('allows offline planning but rejects disconnected exports and stale imports', async () => {
  const { descriptor, db, send, employeeId, picker, snapshot } = await game()
  const prior = snapshot()
  rmSync(descriptor)
  expect(checked(await send({ type: 'read' })).snapshot).toEqual(prior)
  expect((await send({ type: 'preview', employeeId })).ok).toBe(false)
  expect(checked(await send({ type: 'import' })).cancelled).toBe(true)
  expect((await send({ type: 'import', path: 'unexpected' })).ok).toBe(false)
  db.select(null)
  expect((await send({ type: 'import' })).ok).toBe(false)
  expect(picker).toHaveBeenCalledTimes(1)
})

it('resolves a project override once and restores direct then studio scope', async () => {
  const { snapshot, read, employeeId, skillId, send } = await game()
  const mutate = async (action: object) =>
    checked(await send({ ...action, revision: snapshot().revision }))
  await mutate({ type: 'assign', skillId, employeeId: null, assigned: true })
  const override = {
    type: 'override',
    skillId,
    employeeId,
    instructions: 'Use a warm fantasy palette.',
  }
  await mutate(override)
  const sources = () => effectiveSkills(snapshot(), employeeId).map((s) => s.source)
  expect(sources()).toEqual(['Project'])
  expect(skillBrief(snapshot(), read(), employeeId)).toContain(override.instructions)
  await mutate({ ...override, instructions: '' })
  expect(sources()).toEqual(['Employee'])
  expect(skillBrief(snapshot(), read(), employeeId)).not.toContain(override.instructions)
  await mutate({ type: 'assign', skillId, employeeId, assigned: false })
  expect(sources()).toEqual(['Studio'])
  expect(skillBrief(snapshot(), read(), 'unknown')).toBe('')
})

it('accepts the templates and rejects credentials, permission fields, path aliases and sparse dependencies', () => {
  skillTemplates.forEach(validateDraft)
  const draft = skillTemplates[0]!
  for (const changes of [
    { name: 'aux' },
    { instructions: 'API_KEY=example' },
    { permissions: 'all' },
    { files: ['scripts/x.py', 'scripts/X.py'].map((path) => ({ path, content: 'example' })) },
    { files: [{ path: 'references/../note.md', content: 'example' }] },
    { files: [{ path: 'references/note.md', content: '猫'.repeat(25000) }] },
    { tools: new Array(2) },
    { tools: ['git --version'] },
  ])
    expect(() => validateDraft({ ...draft, ...changes })).toThrow()
  expect(() =>
    validateIdentity({ employeeId: 'maya', agentId: '../maya', instructions: '', conventions: '' }),
  ).toThrow()
})
