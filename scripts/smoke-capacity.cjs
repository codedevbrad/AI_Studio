const assert = require('node:assert/strict')

module.exports = async ({ team, other, evaluate, maya, click, select, page, until, rendered, reload, switchGame, snapshot }) => {
  const person = (t) => t.members.find(m => m.employeeId === maya)
  const open = async () => {
    const button = '[data-open-profile="' + maya + '"]'
    await rendered(button + ':enabled')
    await click(button)
    await rendered('[data-manual-status]:enabled')
  }
  await switchGame('Moon')
  await rendered('.game-content .project-page h1')
  const moon = async (action) => {
    const result = await evaluate('window.studio.team(' + JSON.stringify(other) + ',' + JSON.stringify(action) + ')')
    assert.ok(result.ok,result.error)
    return result.team
  }
  const second = await moon({ type:'read' })
  const {employeeId, managerId, departmentId} = person(second)
  const updated = await moon({type:'assign', employeeId, managerId, departmentId, role:'Private moon role', allocation:40, revision:second.revision})
  assert.equal(person(updated).otherAllocation,60)
  await switchGame('Hollow Keep')
  await page('team')
  await open()
  const profile = () => evaluate('document.querySelector("[data-profile]").innerText')
  assert.doesNotMatch(await profile(), /Private moon role/)
  assert.equal(person(await team({type:'read'})).otherAllocation,40)
  await until('document.querySelector("[data-profile] [data-capacity]")?.innerText.includes("0% free")')
  for (const status of ['available','planning','working','waiting','reviewing','blocked','error','offline']) {
    await select('[data-manual-status]',status)
    await until('document.querySelector("[data-manual-status]:enabled")?.value===' + JSON.stringify(status))
    assert.equal(person(await team({type:'read'})).status,status)
    assert.match(await profile(),/Not connected/i)
  }
  await click('[data-close-profile]')
  await switchGame('Moon')
  const latest = await moon({type:'read'})
  assert.equal(person(latest).status,null)
  await moon({type:'assign',employeeId,managerId,departmentId,role:'Private moon role',allocation:55,revision:latest.revision})
  await switchGame('Hollow Keep')
  await page('team')
  await open()
  await until('document.querySelector("[data-profile] [data-capacity]")?.innerText.includes("15% over")')
  await snapshot('capacity')
  await click('[data-close-profile]')
  await reload()
  await open()
  assert.equal(await evaluate('document.querySelector("[data-manual-status]").value'),'offline')
  await click('[data-close-profile]')
  await page('studio')
  const desk = person(await team({type:'read'})).desk
  assert.notEqual(desk,null)
  await rendered('.office canvas')
  const row = '[aria-label="Floor and row"]'
  await rendered(row)
  await select(row,String(Math.floor(desk/12)))
  const seat = '[data-occupant="' + maya + '"][data-worker-status="offline"]'
  await rendered(seat+'[data-worker-pose="rest"]')
  await click('[aria-label="Simulate worker activity"]')
  await rendered(seat+'[data-worker-pose="preview"]')
  await click('[aria-label="Simulate worker activity"]')
  await rendered(seat+'[data-worker-pose="rest"]')
  await click(seat)
  await rendered('[data-profile="' + maya + '"]')
  await click('[data-close-profile]')
  await click('[aria-label="Reset view"]')
  await page('team')
  await rendered('[data-new-employee]')
  console.log('Capacity smoke passed for manual statuses and project isolation')
}
