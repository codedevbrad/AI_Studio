import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, it, onTestFinished } from 'vitest'
import { defaultStaffing } from '../src/shared/staffing'
import { presets, workforce } from '../src/shared/workforce'
import { fixture, result } from './team-fixture'
import { ProjectDatabase } from '../src/main/projects/database'
import { ProjectService } from '../src/main/projects/service'

const create = { type: 'create', kind: 'plan', name: 'Harbour', description: '' }
const fill = { type: 'fillDepartments' } as const

function setup() {
  const folder = mkdtempSync(join(tmpdir(), 'ai-studio-staffing-'))
  const file = join(folder, 'library.sqlite')
  const f = fixture(file)
  onTestFinished(async () => {
    await f.service.close()
    rmSync(folder, { recursive: true, force: true, maxRetries: 3 })
  })
  return { ...f, file }
}

it('staffs each new game from the active directory and preserves the chosen leads and roles on reopen', async () => {
  const { service, file, db, read } = setup()
  expect(db.active()).toBeNull()
  const directory = await service.workforce()
  expect(directory).toEqual(db.workforce())
  expect((await service.request(create)).ok).toBe(true)
  const firstId = db.active()!
  const first = read()
  const primaries = workforce.slice(0, presets.length).map((e) => e.id)
  expect(first.revision).toBe(directory!.revision + 1)
  expect(first.members.map((m) => m.employeeId).sort()).toEqual(workforce.map(e=>e.id).sort())
  expect(first.departments.map((d) => d.name)).toEqual(presets.map((p) => p.name))
  expect(first.departments.map((d) => d.leadId)).toEqual(primaries)
  expect(first.leadId).toBe(primaries[0])
  expect(first.history.length).toBeGreaterThan(0)
  expect(new Set(first.members.map((m) => m.desk)).size).toBe(workforce.length)
  for (const member of first.members) {
    expect(member).toMatchObject({ managerId: null, allocation: 0, desk: expect.any(Number) })
    expect(first.departments.find(d=>d.id===member.departmentId)?.name).toBe(workforce.find(e=>e.id===member.employeeId)?.department)
  }

  const plan = defaultStaffing(first.employees, first.revision)
  const alternate = workforce[presets.length]!
  plan.groups[0]!.employeeIds.reverse()
  expect((await service.request({ ...create, name: 'Night', staffing: plan })).ok).toBe(true)
  const secondId = db.active()!
  const second = read()
  expect(second.members).toHaveLength(workforce.length)
  expect(second.leadId).toBe(alternate.id)
  expect(second.departments[0]?.leadId).toBe(alternate.id)
  expect(second.members.find((m) => m.employeeId === alternate.id)).toMatchObject({
    departmentId: second.departments[0]?.id,
    role: alternate.profile.role,
  })
  db.select(firstId)
  expect(read()).toEqual({ ...first, revision: second.revision })
  db.select(secondId)
  await service.close()
  const reopened = fixture(file)
  try {
    expect(reopened.read()).toEqual(second)
  } finally {
    await reopened.service.close()
  }
})

it('rejects malformed, stale, duplicate and archived choices before registration and rechecks the plan at insert', async () => {
  const { service, db, write, read, createGame } = setup()
  const legacy = await createGame('Legacy')
  const stale = db.previewStaffing()
  const archived = workforce[0]!.id
  write({ type: 'archive', employeeId: archived })
  const before = read()
  expect(db.workforce().employees.some((e) => e.id === archived)).toBe(false)
  const plan = db.previewStaffing()
  expect(plan.groups[0]?.employeeIds).toEqual([workforce[presets.length]!.id])
  const first = plan.groups[0]!
  const change = (update: Record<string, unknown>) => ({
    ...plan,
    groups: [{ ...first, ...update }, ...plan.groups.slice(1)],
  })
  for (const staffing of [
    null,
    {},
    stale,
    { ...plan, revision: '1' },
    { ...plan, extra: true },
    { ...plan, groups: [] },
    { ...plan, groups: plan.groups.slice().reverse() },
    change({ extra: true }),
    change({ employeeIds: [] }),
    change({ employeeIds: Object.assign([...first.employeeIds], { unexpected: true }) }),
    { ...plan, groups: Object.assign([...plan.groups], { unexpected: true }) },
    change({ employeeIds: 'invalid' }),
    change({ employeeIds: [archived] }),
    change({ employeeIds: [randomUUID()] }),
    change({ employeeIds: [first.employeeIds[0], first.employeeIds[0]] }),
    change({ employeeIds: plan.groups[1]!.employeeIds }),
  ]) {
    expect((await service.request({ ...create, staffing })).ok).toBe(false)
  }
  expect(() => db.insert({ ...db.get(legacy), id: randomUUID() }, stale)).toThrow(
    /workforce changed/,
  )
  expect(db.list()).toHaveLength(1)
  expect(db.active()).toBe(legacy)
  expect(read()).toEqual(before)
})

it('fills gaps once, retaining custom groups, members, leadership, allocations and unassigned employees', async () => {
  const { write, createGame, read } = setup()
  await createGame('Legacy')
  const add = (name: string) =>
    write({
      type: 'addDepartment',
      fields: { ...presets[0]!, name, description: 'Local notes' },
    }).departments.at(-1)!.id
  const custom = add('Publishing'),
    production = add('production'),
    qa = add('QA')
  const reserved = workforce[1]!.id
  write({ type: 'recruit', employeeId: reserved })
  const projectLead = workforce[2]!.id
  write({ type: 'recruitToDepartment', departmentId: custom, employeeId: projectLead })
  write({ type: 'lead', employeeId: projectLead, departmentId: null })
  write({ type: 'lead', employeeId: projectLead, departmentId: custom })
  const producer = workforce[0]!.id
  write({ type: 'recruitToDepartment', departmentId: production, employeeId: producer })
  const before = write({
    type: 'assign',
    employeeId: producer,
    departmentId: production,
    managerId: projectLead,
    allocation: 65,
    role: 'Producer for this game',
  })
  const after = write(fill)
  expect(after.revision).toBe(before.revision + 1)
  expect(after.leadId).toBe(projectLead)
  expect(after.departments).toHaveLength(presets.length + 1)
  expect(after.departments[0]).toEqual(before.departments[0])
  expect(after.departments.find((d) => d.id === production)).toEqual({
    ...before.departments[1],
    leadId: producer,
  })
  expect(after.departments.find((d) => d.id === qa)?.leadId).toBe(
    workforce.find((e) => e.department === 'QA')?.id,
  )
  expect(after.departments.every((d) => d.leadId)).toBe(true)
  expect(after.members).toEqual(expect.arrayContaining(before.members))
  expect(after.members).toHaveLength(workforce.length)
  expect(after.departments.find((d) => d.name === 'Game Design')?.leadId).toBe(
    workforce[presets.length + 1]!.id,
  )
  expect(write(fill)).toEqual(after)
  expect(read()).toEqual(after)
})

it('recruits into exactly one selected department and rejects foreign departments and existing members', async () => {
  const { db, write, tryWrite, createGame, read } = setup()
  const first = await createGame('A')
  const departmentId = write({ type: 'addDepartment', fields: presets[0]! }).departments[0]!.id
  await createGame('B')
  const employeeId = workforce[0]!.id
  const action = { type: 'recruitToDepartment', departmentId, employeeId } as const
  const before = read()
  expect(tryWrite(action).ok).toBe(false)
  expect(read()).toEqual(before)
  db.select(first)
  const after = write(action)
  expect(after.members).toMatchObject([
    { employeeId, departmentId, desk: expect.any(Number), allocation: 0 },
  ])
  expect(after.departments[0]?.leadId).toBeNull()
  expect(tryWrite(action).ok).toBe(false)
  expect(read()).toEqual(after)
})

it('rolls back a mid-batch failure and makes no changes when there are too few available people', async () => {
  const { service, db, createGame, file, read, tryWrite, write } = setup()
  const legacy = await createGame('Existing')
  const before = read()
  const sql = new DatabaseSync(file)
  try {
    sql.exec(`CREATE TRIGGER stop_staffing BEFORE INSERT ON memberships
      WHEN (SELECT count(*) FROM memberships)=3 BEGIN SELECT RAISE(ABORT,'stop'); END;`)
    expect((await service.request(create)).ok).toBe(false)
    expect(tryWrite(fill).ok).toBe(false)
    expect(db.active()).toBe(legacy)
    expect(db.list()).toHaveLength(1)
    expect(read()).toEqual(before)
    sql.exec('DROP TRIGGER stop_staffing')
  } finally {
    sql.close()
  }
  for (const entry of workforce.slice(presets.length - 1))
    write({ type: 'archive', employeeId: entry.id })
  const scarce = read()
  expect(tryWrite(fill).ok).toBe(false)
  expect((await service.request(create)).ok).toBe(false)
  expect(db.list()).toHaveLength(1)
  expect(read()).toEqual(scarce)
})

it('staffs an import without modifying the Unreal folder and rejects stale plans before opening a picker', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'ai-studio-staff-import-'))
  const descriptor = join(folder, 'Island.uproject')
  const content = JSON.stringify({ FileVersion: 3, EngineAssociation: '5.5' })
  writeFileSync(descriptor, content)
  let picks = 0
  const db = new ProjectDatabase(':memory:')
  const cancel = async () => null
  const service = new ProjectService(
    db,
    {
      folder: cancel,
      artwork: cancel,
      backup: cancel,
      descriptor: async () => {
        picks++
        return descriptor
      },
    },
    () => {},
  )
  onTestFinished(async () => {
    await service.close()
    rmSync(folder, { recursive: true, force: true, maxRetries: 3 })
  })
  const action = { ...create, kind: 'import' }
  expect(
    (await service.request({ ...action, staffing: { ...db.previewStaffing(), revision: -1 } })).ok,
  ).toBe(false)
  expect(picks).toBe(0)
  expect((await service.request(action)).ok).toBe(true)
  expect(picks).toBe(1)
  const team = result(db.team(db.active()!, { type: 'read' }))
  expect(team.departments).toHaveLength(presets.length)
  expect(team.members).toHaveLength(workforce.length)
  expect(team.departments.every((d) => d.leadId)).toBe(true)
  expect(readdirSync(folder)).toEqual(['Island.uproject'])
  expect(readFileSync(descriptor, 'utf8')).toEqual(content)
})
