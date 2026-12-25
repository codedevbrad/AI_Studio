const assert = require('node:assert/strict')
module.exports = async ({
  view,
  evaluate,
  team,
  select,
  maya,
  click,
  rendered,
  until,
  fill,
  snapshot,
  fits,
  reload,
}) => {
  await view('departments')
  await rendered('[data-new-department]')
  const fresh = () => team({ type: 'read' })
  const add = async (name) => {
    await click('[data-new-department]')
    await rendered('[data-dept-preset]')
    await select('[data-dept-preset]', name)
    await click('[data-save-department]')
    await until('!document.querySelector(".dept-modal[open]")')
    const id = (await fresh()).departments.find((d) => d.name === name).id
    await rendered('[data-department="' + id + '"]')
    return id
  }
  const art = await add('World Art')
  const engineering = await add('Engineering')
  const ben = (await fresh()).employees.find((e) => e.name === 'Oliver').id
  await select('[data-project-lead]', ben)
  await reload()
  await view('departments')
  await rendered('[data-assign-member="' + maya + '"]')
  const assign = async (dept) => {
    await click('[data-assign-member="' + maya + '"]')
    await rendered('#member-department')
    await select('#member-department', dept)
    await select('#member-manager', ben)
    await fill('member-allocation', '60')
    await fill('member-role', 'Technical artist')
    await click('[data-save-assignment]')
    await until('!document.querySelector(".dept-modal[open]")')
  }
  await assign(art)
  await click('[data-department="' + art + '"]')
  await select('[data-department-lead]', maya)
  const initial = await fresh()
  assert.equal(initial.leadId, ben)
  assert.equal(initial.departments.find((d) => d.id === art).leadId, maya)
  await fits('Departments')
  await snapshot('departments')
  await assign(engineering)
  const after = await fresh()
  assert.equal(after.departments.find((d) => d.id === art).leadId, null)
  const moved = after.members.find((m) => m.employeeId === maya)
  assert.equal(moved.departmentId, engineering)
  assert.equal(moved.managerId, ben)
  assert.equal(moved.allocation, 60)
  assert.equal(moved.role, 'Technical artist')
  await click('[data-team-history]')
  await rendered('[data-history-events]')
  await snapshot('team-history')
  await click('.dept-modal button[aria-label="Close"]')
  await reload()
  await view('departments')
  await rendered('[data-project-lead]')
  const saved = await fresh()
  assert.equal(saved.members.length, 8)
  assert.deepEqual(saved.members, after.members)
  assert.equal(saved.leadId, ben)
  assert.deepEqual(saved.history, after.history)
  await team({type:'create',revision:saved.revision,join:false,profile:{
    name:'Extra recruit',role:'Engineer',specialisation:'',seniority:'',responsibilities:'',personality:'',colour:'#a6bcff'
  }})
  await reload()
  await view('departments')
  await rendered('[data-fill-departments]')
  await click('[data-fill-departments]')
  await rendered('[data-confirm-fill]')
  await click('[data-confirm-fill]')
  await until('document.querySelectorAll("[data-department]").length === 8')
  const filled = await fresh()
  assert.equal(filled.leadId, ben)
  assert.equal(filled.departments.find((d) => d.id === engineering).leadId, maya)
  assert.ok(filled.departments.every((d) => d.leadId))
  assert.deepEqual(filled.members.slice(0, 8), saved.members)
  await click('[data-department="' + engineering + '"]')
  await rendered('[data-dept-recruit]')
  const candidate = await evaluate('document.querySelector("[data-dept-recruit]").options[1]?.value')
  assert.ok(candidate)
  await select('[data-dept-recruit]', candidate)
  await click('[data-dept-add]')
  await rendered('[data-dept-release="' + candidate + '"]')
  await fits('Department recruitment')
  await snapshot('staffed-departments')
  await click('[data-dept-release="' + candidate + '"]')
  await rendered('[data-confirm-release]')
  await click('[data-confirm-release]')
  await until('!document.querySelector("[data-confirm-release]")')
  assert.equal((await fresh()).members.find((m) => m.employeeId === candidate).departmentId, null)
  console.log(
    'Departments smoke passed including lead eligibility, reporting, transfers and history',
  )
}
