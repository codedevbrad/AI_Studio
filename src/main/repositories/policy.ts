import type { RepositoryAction } from '../../shared/repositories'

export class RepositoryError extends Error {}

const owner = /^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i
const name = /^[a-z\d_.-]{1,100}$/i
const protocol = /^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)/i

export function parseRepo(input: string, allowShort = true) {
  if (input.length > 240 || input.trim() !== input || (!allowShort && !protocol.test(input)))
    return null
  const parts = input
    .replace(protocol, '')
    .replace(/\/$/, '')
    .replace(/\.git$/i, '')
    .split('/')
  const [account, slug] = parts
  if (
    parts.length !== 2 ||
    !account ||
    !slug ||
    !owner.test(account) ||
    !name.test(slug) ||
    slug === '.' ||
    slug === '..' ||
    slug.toLowerCase().endsWith('.git')
  )
    return null
  return account + '/' + slug
}

export function validBranch(value: string) {
  return (
    /^[a-z\d_][a-z\d_./-]{0,159}$/i.test(value) &&
    value !== 'HEAD' &&
    !value.includes('..') &&
    value
      .split('/')
      .every(
        (part) => part && !part.startsWith('.') && !part.endsWith('.') && !part.endsWith('.lock'),
      )
  )
}

export function parseAction(raw: unknown): RepositoryAction {
  const fail = (): never => {
    throw new RepositoryError('Check the source control request and try again.')
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fail()
  const input = raw as Record<string, unknown>
  const { type, repo, branch, hash, visibility } = input
  const exact = (...keys: string[]) =>
    Object.keys(input).every((k) => k === 'type' || keys.includes(k))
  if ((type === 'status' || type === 'account' || type === 'open') && exact()) return { type }
  if (type === 'push' && exact('repo', 'branch', 'hash')) {
    if (repo !== undefined && (typeof repo !== 'string' || parseRepo(repo) !== repo)) return fail()
    if (branch !== undefined && (typeof branch !== 'string' || !validBranch(branch))) return fail()
    if (
      hash !== undefined &&
      (typeof hash !== 'string' || !/^(?:[a-f\d]{40}|[a-f\d]{64})$/.test(hash))
    )
      return fail()
    return {
      type,
      ...(repo ? { repo } : {}),
      ...(branch ? { branch } : {}),
      ...(hash ? { hash } : {}),
    }
  }
  if ((type === 'check' || type === 'connect') && exact('repo') && typeof repo === 'string') {
    const target = parseRepo(repo)
    if (!target)
      throw new RepositoryError(
        'Enter owner/repository or a GitHub repository URL without credentials.',
      )
    return { type, repo: target }
  }
  if (
    type === 'create' &&
    exact('owner', 'name', 'visibility') &&
    typeof input.owner === 'string' &&
    typeof input.name === 'string' &&
    (visibility === 'private' || visibility === 'public')
  ) {
    const target = input.owner + '/' + input.name
    if (!owner.test(input.owner) || !name.test(input.name) || parseRepo(target) !== target) {
      throw new RepositoryError(
        'Choose a valid GitHub owner and repository name. Use letters, numbers, dots, underscores or hyphens.',
      )
    }
    return { type, owner: input.owner, name: input.name, visibility }
  }
  if (type === 'branch' && exact('branch') && typeof branch === 'string' && validBranch(branch))
    return { type, branch }
  return fail()
}

export function safeText(input: string) {
  return input
    .replace(/(?:gh[pousr]_|github_pat_)[a-z\d_]+/gi, '[hidden]')
    .replace(/(https?:\/\/)[^\s/@]+@/gi, '$1[hidden]@')
    .replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, ' ')
    .slice(0, 320)
}
