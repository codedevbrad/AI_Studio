const { dialog } = require('electron')
const { join } = require('node:path')
const { existsSync, writeFileSync, readFileSync } = require('node:fs')
const assert = require('node:assert/strict')

function library(game, evaluate) {
  return async (action = { type: 'read' }) => {
    const reply = await evaluate(
      'window.studio.skills(' + JSON.stringify(game.id) + ',' + JSON.stringify(action) + ')',
    )
    assert.ok(reply.ok, reply.error)
    return reply
  }
}

// Assign while the eight-person team is still intact. The following workflow
// removes, archives, restores and recruits Maya before reviewing her skills.
exports.seed = async (game, evaluate, maya) => {
  const send = library(game, evaluate)
  const { snapshot } = await send()
  const skillId = snapshot.skills.find((s) => s.versions[0].name === 'environment-art').id
  await send({
    type: 'assign',
    employeeId: maya,
    skillId,
    assigned: true,
    revision: snapshot.revision,
  })
}

exports.review = async ({
  game,
  evaluate,
  page,
  click,
  rendered,
  until,
  snapshot,
  reload,
  fill,
  window,
}) => {
  const send = library(game, evaluate)
  const team = await evaluate('window.studio.team(' + JSON.stringify(game.id) + ',{type:"read"})')
  const employee = (name) => team.team.employees.find((e) => e.name === name).id
  const maya = employee('Maya Ross')
  const luca = employee('Luca')
  const art = async () =>
    (await send()).snapshot.skills.find((s) => s.versions[0].name === 'environment-art')
  assert.ok((await art()).employees.includes(maya))
  const assigned = (id) => '[data-skill-person="' + id + '"]'
  const libraryTab = '[data-team-view=skills]'
  await page('team')
  await rendered(libraryTab + ':enabled')
  await click(libraryTab)
  await rendered('[data-skill-card="environment-art"]')
  await click('[data-skill-card="environment-art"]')
  await rendered(assigned(maya) + ':checked')
  await click(assigned(luca))
  await rendered(assigned(luca) + ':checked:enabled')
  assert.ok((await art()).employees.includes(luca))
  await snapshot('skills-library')
  await click('[data-skill-edit]')
  await rendered('#skill-instructions')
  await fill('skill-instructions', 'Check the entire composition from the player viewpoint.')
  await click('[data-skill-review]')
  await rendered('[data-skill-impact]')
  const impact = await evaluate('document.querySelector("[data-skill-impact]").innerText')
  assert.match(impact, /Maya Ross/)
  assert.match(impact, /Luca/)
  await click('[data-skill-save]')
  const previous = '[data-skill-restore="1"]'
  await rendered(previous)
  await evaluate(
    'document.querySelector(' + JSON.stringify(previous) + ').closest("details").open=true',
  )
  await click(previous)
  await rendered('[data-skill-save]')
  await click('[data-skill-save]')
  await rendered('[data-skill-edit]:enabled')
  const { versions } = await art()
  assert.equal(versions.length, 3)
  assert.equal(versions[0].instructions, versions[2].instructions)
  await reload()
  await rendered(libraryTab + ':enabled')
  await click(libraryTab)
  await rendered('[data-skill-card="environment-art"]')
  await click('[data-skill-card="environment-art"]')
  await rendered(assigned(luca) + ':checked')
  await rendered(assigned(maya) + ':checked')
  await click(assigned(luca))
  await rendered(assigned(luca) + ':not(:checked):enabled')
  assert.ok((await art()).employees.includes(maya))
  assert.ok(!(await art()).employees.includes(luca))

  const { mkdirSync } = require('node:fs')
  const folder = join(game.root, 'TestSkill')
  mkdirSync(folder)
  const sample = join(folder, 'SKILL.md')
  writeFileSync(
    sample,
    [
      '---',
      'name: check-lighting',
      'description: Compare lighting passes',
      'tools: [nonexistent-studio-command]',
      '---',
      'Review on the target display.',
    ].join('\n'),
  )
  const picker = dialog.showOpenDialog
  try {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [sample] })
    await click('[data-skill-import]')
    await rendered('#skill-name')
    assert.equal(await evaluate('document.querySelector("#skill-name").value'), 'check-lighting')
    await click('[data-skill-save]')
    await rendered('[data-skill-card="check-lighting"]')
    await rendered(assigned(maya) + ':not(:checked):enabled')
    await click(assigned(maya))
    await rendered(assigned(maya) + ':checked:enabled')
  } finally {
    dialog.showOpenDialog = picker
  }
  await click('[data-team-view=team]')
  const opener = '[data-open-profile="' + maya + '"]'
  await rendered(opener)
  await click(opener)
  await rendered('[data-profile-skills]')
  await click('[data-profile-skills]')
  await rendered('[data-skill-override="environment-art"]')
  await click('[data-skill-override="environment-art"]')
  await rendered('#skill-override')
  await fill('skill-override', 'Keep the lanterns amber.')
  await click('[data-save-override]')
  await until(
    'document.querySelector("[data-skill-brief]")?.value.includes("Keep the lanterns amber.")',
  )
  await snapshot('skill-brief')
  await click('[data-preview-export]')
  await rendered('[data-confirm-export]:enabled')
  await until(
    'document.querySelector("[data-skill-preview]").innerText.includes("nonexistent-studio-command")',
  )
  await snapshot('skill-export')
  const skillFile = join(game.root, '.agents', 'skills', 'environment-art', 'SKILL.md')
  assert.equal(existsSync(skillFile), false)
  await click('[data-cancel-export]')
  assert.equal(existsSync(skillFile), false)
  await click('[data-preview-export]')
  await rendered('[data-confirm-export]:enabled')
  const native = dialog.showMessageBox
  let confirmed = false
  try {
    dialog.showMessageBox = async (_window, opts) => {
      assert.equal(opts.title, 'Confirm Codex handoff')
      assert.ok(opts.detail.includes(game.root))
      assert.ok(opts.detail.includes('environment-art/SKILL.md'))
      confirmed = true
      return { response: 1, checkboxChecked: false }
    }
    await click('[data-confirm-export]')
    await send()
    assert.ok(confirmed)
  } finally {
    dialog.showMessageBox = native
  }
  assert.doesNotMatch(readFileSync(skillFile, 'utf8'), /lanterns amber/)
  const { agentId } = (await send()).snapshot.identities.find((i) => i.employeeId === maya)
  const agent = join(game.root, '.codex', 'agents', agentId + '.toml')
  assert.match(readFileSync(agent, 'utf8'), /Keep the lanterns amber/)
  writeFileSync(agent, 'Edited outside Studio')
  const { preview } = await send({ type: 'preview', employeeId: maya })
  assert.ok(preview.diffs.some((d) => d.conflict))
  assert.equal(readFileSync(agent, 'utf8'), 'Edited outside Studio')
  await click('[data-close-profile]')
  window.setContentSize(680, 620)
  await click(libraryTab)
  await rendered('[data-skill-card="environment-art"]')
  await snapshot('skills-compact')
  window.setContentSize(1440, 900)
  console.log(
    'Skills smoke passed for assigned profiles, shared library, private instructions, export and conflicts',
  )
}

// Exercise role requirements before the fixture is converted to a manually staffed game.
exports.profession = async ({
  game, employeeId, evaluate, click, rendered, until, fill, select, snapshot, fits,
}) => {
  const read = async () => (await library(game, evaluate)()).snapshot
  const coreName = 'asset-validation'
  const extraName = 'blender-tree-modelling'
  const core = (state) => state.skills.find((skill) => skill.versions[0].name === coreName)
  const extra = (state) => state.skills.find((skill) => skill.versions[0].name === extraName)
  const before = await read()
  assert.equal(before.skills.filter((s) => s.coreEmployees?.includes(employeeId)).length, 10)
  assert.ok(core(before).coreEmployees.includes(employeeId))
  assert.ok(!extra(before).employees.includes(employeeId))

  await click('[data-team-view="skills"]')
  const filters = [
    ['core', coreName],
    ['specialist', extraName],
    ['shared', 'environment-art'],
  ]
  for (const [category, name] of filters) {
    const button = '[data-skill-category="' + category + '"]'
    const card = '[data-skill-card="' + name + '"]'
    await rendered(button + ':enabled')
    await click(button)
    await rendered(card)
    const kinds = await evaluate(
      'Array.from(document.querySelectorAll("[data-skill-card] [data-kind]"), el => el.dataset.kind)',
    )
    assert.ok(kinds.length && kinds.every((kind) => kind === category))
    await fill('skill-search', name.replaceAll('-', ' '))
    await rendered(card)
    await click(card)
    const person = '[data-skill-person="' + employeeId + '"]'
    await rendered(person + (category === 'core' ? ':checked:disabled' : ':enabled'))
    assert.equal(await evaluate('!!document.querySelector("[data-skill-global]")'), category === 'shared')
    assert.equal(await evaluate('!!document.querySelector("[data-skill-archive]")'), category !== 'core')
    await fill('skill-search', '')
  }
  await click('[data-team-view="team"]')
  const opener = '[data-open-profile="' + employeeId + '"]'
  await rendered(opener)
  await click(opener)
  await click('[data-profile-skills]')
  const required = '[data-skill-core="' + coreName + '"]'
  await rendered(required)
  await until('document.querySelectorAll("[data-skill-core]").length===10')
  assert.equal(await evaluate('!!document.querySelector("[data-profile-core] input")'), false)
  await fits('Profession skills')
  await snapshot('profession-skills')

  await click('[data-specialist-catalog] > summary')
  await select('[data-optional-category]', 'specialist')
  const toggle = '[data-catalog-assign="' + extraName + '"]'
  await rendered(toggle + ':not(:checked):enabled')
  await click(toggle)
  await rendered(toggle + ':checked:enabled')
  assert.ok(extra(await read()).employees.includes(employeeId))
  await click('[data-specialist-catalog] > summary')

  const instruction = 'Check tree mesh scale against the Hollow Keep lantern.'
  const override = '[data-skill-override="' + coreName + '"]'
  await click(override)
  await rendered('#skill-override')
  await fill('skill-override', instruction)
  await click('[data-save-override]')
  await until('document.querySelector("[data-skill-brief]").value.includes(' + JSON.stringify(instruction) + ')')
  const edited = await read()
  assert.deepEqual(core(edited), core(before))
  assert.ok(edited.overrides.some((item) => item.employeeId === employeeId &&
    item.skillId === core(before).id && item.instructions === instruction))
  await click(override)
  await rendered('[data-remove-override]:enabled')
  await click('[data-remove-override]')
  await until('!document.querySelector("[data-skill-brief]").value.includes(' + JSON.stringify(instruction) + ')')
  await click('[data-specialist-catalog] > summary')
  await click(toggle)
  await rendered(toggle + ':not(:checked):enabled')
  const after = await read()
  assert.deepEqual(after.overrides, before.overrides)
  assert.deepEqual(extra(after), extra(before))
  assert.deepEqual(core(after), core(before))
  await rendered(required)
  await click('[data-close-profile]')
  console.log('Core skills, category filters, optional skills and project instruction isolation passed')
}
