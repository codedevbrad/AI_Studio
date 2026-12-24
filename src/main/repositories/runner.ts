import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const run = promisify(execFile)

export async function cli(executable: 'git' | 'gh' | 'git-lfs', args: string[], network = false) {
  const clean = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !/^GIT_|^GH_|^GITHUB_|^SSH_ASKPASS/i.test(key)),
  )
  const { stdout } = await run(executable, args, {
    env: {
      ...clean,
      GH_HOST: 'github.com',
      GH_PROMPT_DISABLED: '1',
      GH_NO_UPDATE_NOTIFIER: '1',
      GIT_TERMINAL_PROMPT: '0',
      GIT_ALLOW_PROTOCOL: network ? 'https' : '',
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_ATTR_NOSYSTEM: '1',
      GIT_NO_LAZY_FETCH: '1',
      GIT_NO_REPLACE_OBJECTS: '1',
      GIT_LFS_SKIP_SMUDGE: '1',
      LC_ALL: 'C',
    },
    timeout: network ? 30000 : 6000,
    windowsHide: true,
    maxBuffer: 512 * 1024,
  })
  return stdout.replace(/\r?\n$/, '')
}

export function git(root: string, args: string[], network = false) {
  return cli(
    'git',
    [
      '-C',
      root,
      '--no-optional-locks',
      '-c',
      'core.hooksPath=/dev/null',
      '-c',
      'core.fsmonitor=false',
      '-c',
      'core.attributesFile=/dev/null',
      '-c',
      'core.untrackedCache=false',
      // Respect LFS attributes without running game-provided filter programs.
      '-c',
      'filter.lfs.process=',
      '-c',
      'filter.lfs.clean=',
      '-c',
      'filter.lfs.smudge=',
      '-c',
      'filter.lfs.required=false',
      ...(network
        ? [
            '-c',
            'credential.helper=',
            '-c',
            'credential.helper=!gh auth git-credential',
            '-c',
            'http.followRedirects=false',
            '-c',
            'push.followTags=false',
          ]
        : []),
      ...args,
    ],
    network,
  )
}
