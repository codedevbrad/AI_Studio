const assert = require('node:assert/strict')
const { realpathSync } = require('node:fs')
const { basename, join } = require('node:path')
const { app, dialog } = require('electron')
const { defaults } = require('./smoke-milestones.cjs')

// Only the throwaway Hollow Keep project from smoke-workspaces may receive these examples.
module.exports = async ({
  game,
  page,
  click,
  rendered,
  until,
  evaluate,
  fits,
  snapshot,
  reload,
  window,
}) => {
  const profile = realpathSync.native(app.getPath('userData'))
  assert.ok(process.argv.includes('--game-only'))
  assert.equal(app.getName(), 'AI Studio Smoke')
  assert.match(basename(profile), /^studio-check-/)
  assert.equal(game.root, join(profile, 'Games', 'Hollow Keep'))

  const call = async (action) => {
    const reply = await evaluate(
      'window.studio.gameBuild(' + JSON.stringify(game.id) + ',' + JSON.stringify(action) + ')',
    )
    assert.equal(reply.ok, true, reply.error)
    assert.equal(reply.build.projectId, game.id)
    return reply.build
  }
  let build = await call({ type: 'read' })
  assert.deepEqual(
    build.milestones.map((m) => m.title),
    defaults,
  )
  assert.deepEqual(
    build.features.filter((f) => f.milestoneId !== build.milestones[0].id).map((f) => f.title),
    ['Zombie hearing'],
  )
  assert.equal(build.revisions.length, 2)
  const save = async (action) => {
    build = await call({ ...action, version: build.version })
  }
  const slice = build.milestones[2].id
  for (const feature of build.features) {
    const { id, title, description, milestoneId, category, kind } = feature
    const updates =
      milestoneId === build.milestones[0].id
        ? { status: 'Done' }
        : { status: 'In progress', milestoneId: slice }
    await save({
      type: 'feature',
      id,
      value: { title, description, milestoneId, category, kind, ...updates },
    })
  }

  // Milestones are one-based. Zero is deliberately outside the scheduled work.
  const rows = [
    [2, 'Done', 'Gameplay', 'Player movement'],
    [2, 'Done', 'Programming', 'Shared interaction system'],
    [2, 'Done', 'Level Design', 'Old market district'],
    [2, 'Done', 'Gameplay', 'Scavenging and loot'],
    [2, 'Done', 'Artificial Intelligence', 'Undead patrols'],
    [3, 'Done', 'World Design', 'Day and night cycle'],
    [3, 'Done', 'Art & Assets', 'Woodland cabin kit', 'Asset creation'],
    [3, 'Done', 'Gameplay', 'Hunger and thirst'],
    [3, 'In progress', 'Programming', 'Inventory and stacking'],
    [3, 'In progress', 'Gameplay', 'Tool crafting'],
    [3, 'In progress', 'Level Design', 'Flooded chapel escape'],
    [3, 'In review', 'UI & UX', 'Survival HUD', 'Minor change'],
    [3, 'In review', 'Audio', 'Dusk ambience', 'Asset creation'],
    [3, 'Planned', 'Programming', 'Camp saves'],
    [4, 'Planned', 'Gameplay', 'Base construction'],
    [4, 'Planned', 'Programming', 'Drawbridge controls'],
    [4, 'Planned', 'Artificial Intelligence', 'Horde navigation'],
    [4, 'Planned', 'Art & Assets', 'Barricade kit', 'Asset creation'],
    [4, 'Planned', 'Audio', 'Watchtower bells'],
    [5, 'Planned', 'UI & UX', 'First night tutorial'],
    [6, 'Planned', 'Optimisation', 'Frame budgets'],
    [7, 'Planned', 'Testing & Bugs', 'Save compatibility'],
    [8, 'Planned', 'Testing & Bugs', 'Verify the released build'],
    [0, 'Done', 'World Design', 'Rain and ground splashes', 'Minor change'],
    [0, 'Done', 'Optimisation', 'Distant foliage', 'Minor change'],
    [0, 'Done', 'Testing & Bugs', 'Camera clipping', 'Fix'],
    [0, 'Done', 'Testing & Bugs', 'Door obstruction', 'Fix'],
    [0, 'Done', 'Audio', 'Footstep surfaces', 'Asset creation'],
  ]
  for (const [index, status, category, title, kind = 'Major feature'] of rows) {
    const milestoneId = index ? build.milestones[index - 1].id : null
    await save({
      type: 'feature',
      id: null,
      value: { title, description: '', milestoneId, category, kind, status },
    })
  }

  const roster = await evaluate('window.studio.team(' + JSON.stringify(game.id) + ',{type:"read"})')
  assert.equal(roster.ok, true, roster.error)
  const assigned = new Set(roster.team.members.map((m) => m.employeeId))
  const roles = new Map(
    roster.team.employees.filter((e) => assigned.has(e.id)).map((e) => [e.role, e.id]),
  )
  for (const [name, role, title, reason, kind, outside] of [
    [
      'Game Art Direction',
      'Environment Artist',
      'Choose warm shelter lights',
      'Make safe buildings visible at dusk.',
    ],
    [
      'Shared interaction system',
      'Unreal Engineer',
      'Share one use command',
      'Doors and crates need the same reach check.',
    ],
    [
      'Undead patrols',
      'AI Engineer',
      'Remember the last sighting',
      'Let players escape around corners.',
    ],
    [
      'Woodland cabin kit',
      'Prop Artist',
      'Create two-metre wall modules',
      'Reuse beams across layouts.',
    ],
    [
      'Woodland cabin kit',
      'Gameplay Programmer',
      'Isolate each cabin light switch',
      'Prevent switching a second cabin by accident.',
      'Fix',
      true,
    ],
    [
      'Day and night cycle',
      'Technical Artist',
      'Synchronise sky and fog',
      'Keep the dusk transition consistent.',
    ],
    [
      'Footstep surfaces',
      'Sound Designer',
      'Record timber and gravel steps',
      'Make a change of ground audible.',
    ],
    [
      'Tool crafting',
      'Game Designer',
      'Add a stone axe recipe',
      'Make the first gathering trip useful.',
    ],
    [
      'Survival HUD',
      'UI Designer',
      'Highlight critical thirst',
      'Leave space for the interaction prompt.',
    ],
    [
      'Door obstruction',
      'QA Engineer',
      'Pause doors blocked by players',
      'Avoid trapping the player against a wall.',
    ],
    [
      'Dusk ambience',
      'Sound Designer',
      'Blend forest calls at dusk',
      'Preserve nearby movement cues.',
    ],
    [
      'Inventory and stacking',
      'Unreal Engineer',
      'Keep damaged tools separate',
      'Stacking must preserve durability.',
      'Fix',
    ],
    [
      'Zombie hearing',
      'AI Engineer',
      'Tune hearing through closed doors',
      'Use the same attenuation at the chapel and keep.',
      'Minor change',
    ],
  ]) {
    const feature = build.features.find((f) => f.title === name)
    const employeeId = roles.get(role)
    assert.ok(feature && employeeId, name + ' / ' + role)
    await save({
      type: 'revision',
      value: {
        featureId: feature.id,
        title,
        kind: kind ?? feature.kind,
        reason,
        employeeId,
        independent: outside || !feature.milestoneId,
        verification: '',
        commit: null,
        paths: [],
      },
    })
  }
  // Only the two finished milestones in this isolated example receive approval.
  const confirm = dialog.showMessageBox
  let confirmations = 0
  try {
    dialog.showMessageBox = async () => {
      confirmations++
      return { response: 1 }
    }
    for (const { id } of build.milestones.slice(0, 2)) await save({ type: 'approve', id })
    assert.equal(confirmations, 2)
  } finally {
    dialog.showMessageBox = confirm
  }
  await page('game-build')
  await reload()
  await rendered('[data-build-overview]')
  const saved = await call({ type: 'read' })
  assert.deepEqual(saved, build)
  assert.deepEqual(
    [saved.milestones.length, saved.features.length, saved.revisions.length],
    [8, 36, 15],
  )
  assert.equal(saved.revisions.find((r) => r.number === 2).milestoneTitle, 'Playable Prototype')
  assert.equal(new Set(saved.features.map((f) => f.category)).size, 10)
  const list = (selector, attr) =>
    evaluate(
      'Array.from(document.querySelectorAll(' +
        JSON.stringify(selector) +
        '), e => e.' +
        attr +
        ')',
    )
  assert.deepEqual(await list('.bv-metrics span', 'textContent'), [
    '36 features',
    '4 in progress',
    '2 in review',
    '15 revisions',
  ])
  assert.deepEqual(
    await list('[data-build-overview] [data-milestone] progress', 'value'),
    [7, 5, 3, 0, 0, 0, 0, 0],
  )
  await until(
    'document.querySelector("[data-build-overview]").innerText.includes("2 of 8 approved")',
  )
  assert.deepEqual(await list('[data-build-overview] [data-milestone]', 'dataset.state'), [
    'approved',
    'approved',
    'active',
    'planned',
    'planned',
    'planned',
    'planned',
    'planned',
  ])
  assert.deepEqual(await list('[data-overview-revision]', 'dataset.overviewRevision'), [
    '15',
    '14',
    '13',
    '12',
    '11',
    '10',
  ])
  assert.equal((await list('[data-overview-feature]', 'dataset.overviewFeature')).length, 6)
  await click('[data-build-tab="milestones"]')
  await rendered('[data-milestone="' + slice + '"][aria-pressed="true"]')
  await rendered('[data-suggestions]')
  await click('[data-build-tab="overview"]')
  await rendered('[data-independent-work]')
  await click('[data-independent-work]')
  await rendered('[data-revision="7"]')
  assert.deepEqual(await list('[data-revision]', 'dataset.revision'), ['12', '9', '7', '1'])
  assert.equal((await list('[data-feature-row]', 'dataset.featureRow')).length, 5)

  await click('[data-build-tab="categories"]')
  await rendered('[data-build-categories]')
  const counts = await list('[data-category] progress', 'max')
  assert.equal(counts.length, 10)
  assert.equal(
    counts.reduce((n, size) => n + size, 0),
    36,
  )
  await click('[data-category="Gameplay"]')
  await rendered('#build-filter-milestone')
  const choose = async (id, value) => {
    const select = 'document.getElementById(' + JSON.stringify(id) + ')'
    await evaluate(
      '(() => { const el = ' +
        select +
        '; el.value = ' +
        JSON.stringify(value) +
        '; el.dispatchEvent(new Event("change",{bubbles:true})) })()',
    )
    await until(select + '.value === ' + JSON.stringify(value))
  }
  await choose('build-filter-milestone', slice)
  await choose('build-filter-status', 'In progress')
  await until('document.querySelectorAll("[data-feature-result]").length === 1')
  assert.deepEqual(await list('[data-feature-result] b', 'textContent'), ['Tool crafting'])
  await click('[data-build-tab="overview"]')
  await rendered('[data-overview-revision="15"]')
  await fits('Populated Game Build')
  window.setContentSize(1440, 1230)
  await snapshot('game-overview-populated')
  console.log(
    'Populated project passed: eight milestones, two approvals, 36 features, 15 revisions, ten categories and independent work',
  )
}
