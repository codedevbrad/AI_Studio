const assert = require('node:assert/strict')
module.exports = async ({ evaluate, click, until, snapshot }) => {
  const select = async (selector, value) =>
    evaluate(
      `(()=>{const el=document.querySelector(${JSON.stringify(selector)});el.value=${JSON.stringify(value)};el.dispatchEvent(new Event('change',{bubbles:true}))})()`,
    )
  const show = (selector) => until('!!document.querySelector(' + JSON.stringify(selector) + ')')
  await click('nav a[href="/settings"]')
  await show('[data-agent-provider="disabled"]')
  assert.equal(await evaluate("window.studio.provider({type:'run'}).then(r=>r.ok)"), false)
  assert.equal(
    await evaluate("window.studio.provider({type:'set',mode:'codex'}).then(r=>r.ok)"),
    false,
  )
  await select('#studio-provider', 'manual')
  await show('[data-agent-provider="manual"]')
  await click('nav a[href="/projects"]')
  await show('[data-projects]')
  await click('nav a[href="/settings"]')
  await show('[data-agent-provider="manual"]')
  const state = await evaluate("window.studio.provider({type:'read'}).then(r=>r.state)")
  assert.deepEqual(state, { mode: 'manual', dispatch: false, checking: false, last: null })
  await snapshot('agent-provider')
  console.log('Handoff settings passed without contacting a provider.')
}
