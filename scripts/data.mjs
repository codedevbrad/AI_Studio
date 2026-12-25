import { join } from 'node:path'
import { manageLibrary, usage } from '../src/main/projects/cleanup.ts'

const args = process.argv.slice(2)
try {
  if (!args.length || args[0] === '--help') console.log(usage)
  else {
    if (!process.env.APPDATA) throw Error('Missing Windows app data location.')
    const file = join(process.env.APPDATA, 'AI Studio', 'studio.sqlite')
    console.log('Library:', file)
    console.log(manageLibrary(file, args))
  }
} catch (error) {
  console.error('Cleanup stopped.', error.message)
  process.exitCode = 1
}
