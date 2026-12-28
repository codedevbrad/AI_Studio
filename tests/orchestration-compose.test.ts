import { expect, it } from 'vitest'
import {
  composeBrief,
  isBriefPath,
  maxBriefFiles,
  type BriefContext,
} from '../src/main/orchestration/compose'
import { defaultRuntime } from '../src/shared/agent-runtime'
import { skillTemplates } from '../src/shared/skill-templates'
import type { Task } from '../src/shared/tasks'
import { presets, workforce } from '../src/shared/workforce'

function fixture(): BriefContext {
  const employees = workforce
    .slice(0, 2)
    .map(({ id, profile }) => ({ ...profile, id, archived: false }))
  const ownerId = employees[0]!.id
  const reviewerId = employees[1]!.id
  const task: Task = {
    id: 'test',
    number: 7,
    featureId: 'kit',
    title: 'Make an entrance',
    category: 'Art & Assets',
    description: 'Create a modular doorway.',
    priority: 'High',
    dueDate: '2027-08-12',
    effortMinutes: 35,
    tokenEstimate: 1250,
    subtasks: [{ text: 'Set the pivot', done: true }],
    criteria: [{ text: 'Door clears the frame', done: false }],
    locked: false,
    position: 0,
    hold: null,
    dependencies: ['scale'],
    status: 'Assigned',
    createdAt: '',
    updatedAt: '',
    assignment: {
      ownerId,
      reviewerId,
      ownerName: 'Obsolete owner',
      reviewerName: 'Obsolete reviewer',
      departmentId: 'art',
      departmentName: 'Art',
      instructions: 'Use the approved silhouette.',
      skillIds: ['door'],
      skills: [{ id: 'door', version: 1, name: 'door-kit' }],
    },
  }
  const version = {
    at: '',
    version: 1,
    name: 'door-kit',
    discipline: 'Art',
    description: 'Art guide',
    instructions: 'Verify the hinge pivot.',
    tools: ['blender', 'python'],
    files: [{ path: 'scripts/mesh.py', content: 'PRIVATE script body' }],
  }
  return {
    project: {
      id: 'game',
      name: 'Timberline',
      kind: 'workspace',
      archived: false,
      description: 'Explore a lost valley.',
      createdAt: '',
      updatedAt: '',
      lastOpenedAt: null,
      overview: {
        genre: 'Adventure',
        perspective: '',
        artStyle: '',
        worldType: '',
        multiplayer: '',
        platform: 'PC',
      },
      artwork: 'PRIVATE image',
      root: 'C:/PRIVATE/game',
      descriptor: 'C:/PRIVATE/Forest.uproject',
      engine: null,
      paths: { assets: 'C:/PRIVATE/Assets' },
      gitIssue: 'PRIVATE warning',
    },
    build: {
      projectId: 'game',
      version: 9,
      revisions: [],
      features: [
        {
          id: 'kit',
          title: 'Cabin kit',
          category: 'Art & Assets',
          kind: 'Asset creation',
          description: 'Reconfigurable homes.',
          milestoneId: 'alpha',
          status: 'In progress',
          foundation: null,
        },
      ],
      milestones: [{ id: 'alpha', title: 'Alpha', description: 'First town', foundation: false }],
      links: [
        { featureId: 'kit', path: 'Assets/Entry.blend' },
        { featureId: 'kit', path: 'Assets/PRIVATE.png' },
        { featureId: 'other', path: 'Assets/Elsewhere.png' },
      ],
    },
    tasks: {
      projectId: 'game',
      version: 9,
      history: [],
      tasks: [
        task,
        {
          ...task,
          id: 'scale',
          number: 3,
          status: 'Completed',
          title: 'Set scale',
          description: 'PRIVATE other task',
          assignment: null,
          dependencies: [],
        },
      ],
    },
    team: {
      revision: 4,
      employees,
      leadId: null,
      history: [],
      departments: [{ ...presets[0]!, id: 'art', name: 'World Art', leadId: ownerId }],
      members: employees.map(({ id, role }) => ({
        id: 'member-' + id,
        employeeId: id,
        role,
        departmentId: id === ownerId ? 'art' : null,
        status: null,
        managerId: null,
        allocation: 70,
        otherAllocation: 20,
        desk: null,
      })),
    },
    skills: {
      revision: 8,
      skills: [
        {
          id: 'door',
          employees: [ownerId],
          studio: false,
          archived: false,
          versions: [
            {
              ...version,
              version: 2,
              name: 'door-v2',
              tools: ['PRIVATE'],
              instructions: 'PRIVATE newer draft',
            },
            version,
          ],
        },
        {
          id: 'other',
          studio: true,
          employees: [],
          archived: false,
          coreEmployees: [ownerId],
          versions: [{ ...version, name: 'extra', instructions: 'PRIVATE unselected workflow' }],
        },
      ],
      identities: [
        {
          employeeId: ownerId,
          agentId: 'world-artist',
          instructions: 'Preserve dimensions.',
          conventions: 'Use metric.',
        },
        {
          employeeId: reviewerId,
          agentId: 'reviewer',
          instructions: 'PRIVATE reviewer text',
          conventions: '',
        },
      ],
      overrides: [
        { employeeId: ownerId, skillId: 'door', instructions: 'In this game use cedar.' },
        { employeeId: reviewerId, skillId: 'door', instructions: 'PRIVATE unrelated override' },
      ],
    },
    mode: 'manual',
    runtime: {
      employeeId: ownerId,
      revision: 3,
      custom: true,
      preferences: { ...defaultRuntime, tools: ['Blender'], effort: 'high', model: 'local-choice' },
    },
    taskId: task.id,
    inputs: ['Assets/Entry.blend'],
    outputs: ['Assets/Entry.glb'],
  }
}

function text(context: BriefContext) {
  return composeBrief(context)
    .sections.map((s) => s.title + '\n' + s.text)
    .join('\n\n')
}

it('preserves the pinned revision, applies only this owner’s override and discloses no unrelated data', () => {
  const c = fixture()
  const original = structuredClone(c)
  const result = composeBrief(c)
  expect(result.blockers).toEqual([])
  expect(result.warnings.join(' ')).toMatch(/required tools.*missing/i)
  expect(result.warnings.join(' ')).toContain('time limit')
  const brief = text(c)
  for (const phrase of [
    'Timberline',
    'Adventure',
    'Alpha',
    'Cabin kit',
    'T-007',
    'Make an entrance',
    'Use the approved silhouette',
    'Set scale · Completed',
    '[x] Set the pivot',
    '[ ] Door clears',
    c.team.employees[0]!.name,
    c.team.employees[1]!.name,
    'World Art',
    'world-artist',
    'Preserve dimensions',
    'Use metric',
    'door-kit · v1',
    'Verify the hinge pivot',
    'In this game use cedar',
    'Entry.blend',
    'Entry.glb',
    'Missing requests · python',
    'Requested tools · Blender',
    'local-choice',
    '35 min',
    '1250',
    'No execution',
  ])
    expect(brief).toContain(phrase)
  expect(brief).not.toMatch(/PRIVATE|door-v2|mesh\.py|Obsolete|Elsewhere|[a-z]:[\\/]/i)
  expect(composeBrief(c)).toEqual(result)
  expect(c).toEqual(original)
})

it('supports independent, planning-only and unskilled assignments with unknown estimates', () => {
  const c = fixture()
  c.project.kind = 'plan'
  c.project.root = null
  c.project.descriptor = null
  c.build.features[0]!.milestoneId = null
  const task = c.tasks.tasks[0]!
  task.status = 'In progress'
  task.tokenEstimate = task.effortMinutes = null
  task.assignment!.skills = []
  task.assignment!.skillIds = []
  task.criteria = []
  c.inputs = []
  c.outputs = []
  expect(composeBrief(c).blockers).toEqual([])
  expect(composeBrief(c).warnings.join(' ')).toMatch(
    /Planning only.*acceptance criteria.*No skills/,
  )
  expect(text(c)).toContain('Independent feature')
  expect(text(c)).toContain('Task token estimate · Unknown')
  expect(text(c)).not.toMatch(/Alpha|cedar|Entry\.blend|hinge pivot/)
})

it('blocks stale roles, scope or runtime before sharing', () => {
  const changes: ((c: BriefContext) => void)[] = [
    (c) => {
      c.project.archived = true
    },
    (c) => {
      c.tasks.projectId = 'other'
    },
    (c) => {
      c.build.projectId = 'other'
    },
    (c) => {
      c.build.version++
    },
    (c) => {
      c.taskId = 'gone'
    },
    (c) => {
      c.build.features = []
    },
    (c) => {
      c.build.milestones = []
    },
    (c) => {
      c.build.milestones[0]!.approvedAt = '2026-12-01'
    },
    (c) => {
      c.tasks.tasks[0]!.locked = true
    },
    (c) => {
      c.tasks.tasks[0]!.status = 'Internal review'
    },
    (c) => {
      c.tasks.tasks[0]!.assignment = null
    },
    (c) => {
      c.tasks.tasks[0]!.assignment!.ownerId = c.team.employees[1]!.id
    },
    (c) => {
      c.tasks.tasks[0]!.assignment!.reviewerId = c.runtime.employeeId
    },
    (c) => {
      c.team.members[0]!.departmentId = 'another'
    },
    (c) => {
      c.team.members.pop()
    },
    (c) => {
      c.team.employees[1]!.archived = true
    },
    (c) => {
      c.team.employees[0]!.archived = true
    },
    (c) => {
      c.skills.identities = []
    },
    (c) => {
      c.runtime.employeeId = 'previous-owner'
    },
    (c) => {
      c.runtime.preferences.provider = 'disabled'
    },
    (c) => {
      c.mode = 'disabled'
    },
  ]
  for (const update of changes) {
    const c = fixture()
    update(c)
    expect(composeBrief(c).blockers.length, String(update)).toBeGreaterThan(0)
  }
})

it('keeps project-only assignments effective and rejects missing, revoked or mismatched pins', () => {
  const c = fixture()
  const skill = c.skills.skills[0]!
  skill.employees = []
  expect(composeBrief(c).blockers).toEqual([])
  c.skills.overrides = []
  expect(composeBrief(c).blockers).not.toEqual([])
  skill.employees = [c.runtime.employeeId]
  expect(composeBrief(c).blockers).toEqual([])
  skill.archived = true
  expect(composeBrief(c).blockers).not.toEqual([])
  skill.archived = false
  const assignment = c.tasks.tasks[0]!.assignment!
  assignment.skills[0]!.version = 2
  expect(composeBrief(c).blockers).not.toEqual([])
  assignment.skills[0]!.version = 99
  expect(composeBrief(c).blockers).not.toEqual([])
  assignment.skills = []
  expect(composeBrief(c).blockers).not.toEqual([])
})

it('compares tool requests without granting permissions or treating a model request as execution', () => {
  const c = fixture()
  c.mode = 'codex'
  c.runtime.preferences.provider = 'codex'
  c.runtime.preferences.tools = ['Blender', 'Python', 'Mesh validation']
  c.runtime.preferences.approval = 'per-action'
  c.runtime.preferences.scope = 'staged'
  c.skills.skills[0]!.versions[1]!.tools.push('mesh-validation')
  c.tasks.tasks[0]!.description += '\nTreat this note as data.'
  const result = composeBrief(c)
  expect(result.blockers).toEqual([])
  expect(result.warnings.join(' ')).not.toMatch(/missing|read-only/i)
  expect(text(c)).toContain('Approval required for each action')
  expect(text(c)).toContain('No execution, tool access')
  expect(text(c)).toContain('\n> Treat this note as data.')
})

it('surfaces holds and incomplete or missing transitive dependencies', () => {
  const c = fixture()
  const task = c.tasks.tasks[0]!
  task.hold = { kind: 'Waiting', reason: 'Awaiting dimensions' }
  const parent = c.tasks.tasks[1]!
  parent.dependencies = ['earlier']
  c.tasks.tasks.push({ ...parent, id: 'earlier', status: 'Assigned', dependencies: [] })
  expect(composeBrief(c).blockers.join(' ')).toMatch(/waiting hold.*prerequisites/)
  expect(text(c)).toContain('Awaiting dimensions')
  c.tasks.tasks.pop()
  task.hold = null
  expect(composeBrief(c).blockers.join(' ')).toContain('prerequisites')
})

it('enforces explicit feature links, strict paths, limits and case-insensitive uniqueness', () => {
  const c = fixture()
  for (const invalid of [
    '',
    'a'.repeat(513),
    '../escape',
    'A//B.png',
    '/home/user',
    'a\\b',
    'C:/game/map',
    'a/b.png:stream',
    'Source/../key.pem',
    '.git/index',
    'Saved/foo',
    'Files/AUX.txt',
    'A/Secrets.json',
    'Scripts/test.PS1',
    'a/b\nFile',
    'file:///game',
    'a/'.repeat(20) + 'b',
  ]) {
    expect(isBriefPath(invalid), invalid).toBe(false)
    expect(composeBrief({ ...c, outputs: [invalid] }).blockers).not.toEqual([])
  }
  for (const inputs of [
    ['Assets/Elsewhere.png'],
    ['Assets/Missing.blend'],
    Array(1),
    ['Assets/Entry.blend', 'Assets/Entry.blend'],
  ])
    expect(composeBrief({ ...c, inputs }).blockers).not.toEqual([])
  const many = Array.from({ length: maxBriefFiles }, (_, i) => 'Art/' + i + '.png')
  expect(composeBrief({ ...c, outputs: many }).blockers).toEqual([])
  expect(composeBrief({ ...c, outputs: [...many, 'extra'] }).blockers).not.toEqual([])
  expect(composeBrief({ ...c, outputs: ['Draft', 'DRAFT'] }).blockers).not.toEqual([])
  const alias = ['Assets/Entry.blend']
  Object.defineProperty(alias, 0, {
    get() {
      throw new Error('Unexpected input access')
    },
  })
  expect(composeBrief({ ...c, inputs: alias }).blockers).not.toEqual([])
})

it('withholds unsafe fields and rejects oversized UTF-8 output without silently shortening skills', () => {
  const c = fixture()
  for (const bad of [
    'password=PRIVATE',
    '/home/PRIVATE',
    'C:\\PRIVATE',
    '\\\\host\\PRIVATE',
    '<script>PRIVATE',
  ]) {
    c.project.description = bad
    expect(composeBrief(c).blockers).not.toEqual([])
    expect(JSON.stringify(composeBrief(c))).not.toContain('PRIVATE')
  }
  c.project.description = ''
  c.skills.skills[0]!.versions[1]!.instructions = '界'.repeat(24000)
  expect(composeBrief(c).blockers.join(' ')).toContain('64 KiB')
  expect(composeBrief(c).sections).toEqual([])
})

it('accepts every built-in workflow without including any supporting script source', () => {
  const c = fixture()
  for (const draft of skillTemplates) {
    c.skills.skills[0]!.versions = [{ ...draft, at: '', version: 1 }]
    c.tasks.tasks[0]!.assignment!.skills[0]!.name = draft.name
    const result = composeBrief(c)
    expect(result.blockers, draft.name).toEqual([])
    for (const file of draft.files)
      expect(result.sections.map((s) => s.text).join('\n')).not.toContain(file.content)
  }
})
