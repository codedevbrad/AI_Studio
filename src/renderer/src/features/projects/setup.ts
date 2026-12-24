import type { Project, SetupOptions, SetupStep } from '../../../../shared/projects'
import type {
  RepositoryAction,
  RepositoryInfo,
  RepositoryReply,
} from '../../../../shared/repositories'
import type { GameRoadmapAction, GameRoadmapReply } from '../../../../shared/game-roadmap'

export const initialSetup: SetupOptions = {
  mode: 'empty',
  remote: 'later',
  owner: '',
  repo: '',
  url: '',
  visibility: 'private',
  push: false,
  branch: 'phase-one',
}

export const roadmapLabels = {
  empty: 'Empty roadmap',
  unreal: 'Unreal Engine template',
  codex: 'Design with Codex',
}

export function suggestedRepo(name: string) {
  return name
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
}

export function destination(options: SetupOptions) {
  switch (options.remote) {
    case 'create':
      return options.owner.trim() + '/' + options.repo.trim()
    case 'connect':
      return options.url
        .trim()
        .replace(/^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)/i, '')
        .replace(/\/$/, '')
        .replace(/(?<!\.git)\.git$/i, '')
    case 'later':
      return ''
  }
}

// Do not retain inactive branch, publication, credential-like URL or visibility inputs.
export function settingsFor(kind: Project['kind'], draft: SetupOptions): SetupOptions {
  const creating = draft.remote === 'create'
  return {
    ...draft,
    owner: creating ? draft.owner.trim() : '',
    repo: creating ? draft.repo.trim() : '',
    url: draft.remote === 'connect' ? destination(draft) : '',
    visibility: creating ? draft.visibility : 'private',
    branch: kind === 'import' ? initialSetup.branch : draft.branch.trim(),
    push: kind !== 'import' && draft.remote !== 'later' && draft.push,
  }
}

export function sourceError(options: SetupOptions): string | null {
  const { branch, remote } = options
  if (
    !/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(branch) ||
    branch.includes('..') ||
    /\.$|\.lock$|^HEAD$/i.test(branch)
  ) {
    return 'Choose a valid initial Git branch, such as phase-one.'
  }
  if (remote === 'later') return null
  const path = destination(options)
  if (
    !/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?\/[A-Za-z0-9_.-]{1,100}$/.test(path) ||
    /\/\.+$|\.git$/i.test(path)
  ) {
    return 'Enter a GitHub repository as owner/name. Do not include credentials or query parameters.'
  }
  return null
}

type SetupBridge = {
  gameRoadmap: (id: string, action: GameRoadmapAction) => Promise<GameRoadmapReply>
  repository: (id: string, action: RepositoryAction) => Promise<RepositoryReply>
}

const sameDestination = (info: RepositoryInfo, repo: string) =>
  info.origin?.toLowerCase() === repo.toLowerCase()

// One explicit gesture per stage. Only advance SQLite after that stage succeeds.
// A retry rechecks disk first, even if the last attempt ended after the remote was created.
export async function continueSetup(
  project: Pick<Project, 'id' | 'kind' | 'root' | 'setupStep'> & { setup: SetupOptions },
  bridge: SetupBridge,
  connectInstead = false,
): Promise<SetupStep | null> {
  const { setup, id, setupStep, root } = project
  if (!root || !setupStep || setupStep === 'done') return null
  if (setupStep === 'roadmap') {
    const current = await bridge.gameRoadmap(id, { type: 'read' })
    if (!current.ok) throw new Error(current.error)
    if (!current.initialized) {
      const result = await bridge.gameRoadmap(id, { type: 'init', mode: setup.mode })
      if (!result.ok) throw new Error(result.error)
      if (!result.initialized) throw new Error('Roadmap creation is still pending.')
    }
    return setup.remote === 'later' ? 'done' : 'remote'
  }
  if (setup.remote === 'later') return 'done'
  const repo = destination(setup)
  const current = await bridge.repository(id, { type: 'status' })
  if (!current.ok) throw new Error(current.error)
  if (!current.info.git)
    throw new Error(current.info.warning || 'Initialize Git under Project connections first.')
  if (setupStep === 'remote') {
    if (!sameDestination(current.info, repo)) {
      const action: RepositoryAction =
        setup.remote === 'create' && !connectInstead
          ? { type: 'create', owner: setup.owner, name: setup.repo, visibility: setup.visibility }
          : { type: 'connect', repo }
      const result = await bridge.repository(id, action)
      if (!result.ok) throw new Error(result.error)
      if (result.cancelled) {
        if (result.message) throw new Error(result.message)
        return null
      }
      if (!sameDestination(result.info, repo))
        throw new Error(
          'Could not verify the GitHub connection. Check Source Control before retrying.',
        )
    }
    return project.kind === 'workspace' && setup.push ? 'push' : 'done'
  }
  if (project.kind !== 'workspace' || !setup.push) return 'done'
  const { branch, head, branches } = current.info
  if (!sameDestination(current.info, repo) || branch !== setup.branch || !head) {
    throw new Error(
      'The destination, branch or first commit is unavailable. Check Source Control before publishing.',
    )
  }
  if (branches.some((ref) => ref.name === branch && ref.state === 'published')) return 'done'
  const publishing: RepositoryAction = { type: 'push', repo, branch, hash: head }
  const published = await bridge.repository(id, publishing)
  if (!published.ok) throw new Error(published.error)
  return published.cancelled ? null : 'done'
}
