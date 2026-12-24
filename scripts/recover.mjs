import { resolve } from 'node:path'
import { ProjectDatabase } from '../src/main/projects/database.ts'

const [source, output] = process.argv.slice(2)
if (!source || !output || process.argv.length !== 4) {
  console.error('Usage: npm run recover:library -- <backup.sqlite> <new-file.sqlite>')
  process.exitCode = 1
} else {
  try {
    ProjectDatabase.restoreBackup(resolve(source), resolve(output))
    const recovered = new ProjectDatabase(resolve(output))
    try {
      console.log('Recovered', recovered.list().length, 'projects to', resolve(output))
    } finally {
      recovered.close()
    }
  } catch (error) {
    console.error('Recovery failed. Use a valid AI Studio backup and a new filename.', error.message)
    process.exitCode = 1
  }
}
