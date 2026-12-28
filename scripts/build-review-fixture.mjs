// Separate test entry. Replace BOTH native provider entry points at build time.
// No fixture switch or alternative driver is added to the production main process.
import { build } from 'vite'
import { strict as assert } from 'node:assert'
import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
const replacements = new Set()
const compiled = await build({
  configFile: false,
  logLevel: 'warn',
  plugins: [
    {
      name: 'offline-codex-fixture',
      enforce: 'pre',
      transform(code, id) {
        const path = id.replaceAll('\\', '/')
        if (path.endsWith('/orchestration/provider.ts')) {
          const start = code.indexOf('async function diagnose(')
          const end = code.indexOf('const invalid =', start)
          assert.ok(start >= 0 && end > start)
          replacements.add('probe')
          return (
            code.slice(0, start) +
            "async function diagnose(){return {status:'ready',auth:'chatgpt',models:['gpt-5.4'],truncated:false}}\n" +
            code.slice(end)
          )
        }
        if (path.endsWith('/orchestration/live-launch.ts')) {
          replacements.add('turn')
          return `export async function launchReview(input,emit,signal){
         if(!input.brief.includes('Review the forest palette'))throw Error('Unexpected fixture task.')
         const nonce=crypto.randomUUID()
         emit({type:'thread',threadId:'fixture_'+nonce})
         emit({type:'started',threadId:'fixture_'+nonce,turnId:nonce})
         emit({type:'progress'})
         return new Promise(resolve=>{
           const timer=setTimeout(()=>resolve({status:'completed',text:'Offline fixture. Compare dusk contrast. <b>Plain text only'}),3500)
           signal.addEventListener('abort',()=>{clearTimeout(timer);resolve({status:'cancelled'})},{once:true})
         })
       }`
        }
      },
    },
  ],
  build: {
    ssr: resolve('src/main/index.ts'),
    write: false,
    minify: false,
    rollupOptions: {
      external: ['electron'],
      output: { format: 'cjs', codeSplitting: false },
    },
  },
})
assert.equal(replacements.size, 2)
const parts = Array.isArray(compiled) ? compiled : [compiled]
const chunks = parts.flatMap((part) => part.output).filter((o) => o.type === 'chunk')
assert.equal(chunks.length, 1)
const code = chunks[0].code
assert.ok(
  code.includes('Offline fixture.') && !code.includes('stdio://') && !code.includes('turn/start'),
)
await writeFile('out/main/offline-review.cjs', code)
