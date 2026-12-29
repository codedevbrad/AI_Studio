import { phaseParts } from '../../shared/phase-groups'
import type { RoadmapLinkReply, RoadmapReply } from '../../shared/roadmap'
import { readBranches } from './git'
import { PlanError, readPlans } from './plans'

const repository = 'https://github.com/codedevbrad/AI_Studio'

export async function getRoadmap(root: string): Promise<RoadmapReply> {
  try {
    const plans = await readPlans(root)
    const git = await readBranches(root, [...new Set(plans.map((plan) => plan.branch))])
    return { ok: true, plans, git }
  } catch (error) {
    if (error instanceof PlanError) return { ok: false, error: error.message }
    return { ok: false, error: 'Cannot read the AI Studio roadmap. Check docs/roadmap and try again.' }
  }
}

// The renderer selects a destination by ID. Neither URLs nor raw Git ref names cross in.
export async function openRoadmapLink(
  root: string,
  target: unknown,
  open: (url: string) => Promise<void>,
): Promise<RoadmapLinkReply> {
  let url = repository
  if (target !== 'repository') {
    const match = typeof target === 'string' && /^(phase|plan):([\d.]+)$/.exec(target)
    if (!match || !match[2] || !phaseParts(match[2]))
      return { ok: false, error: 'Unknown roadmap destination.' }
    const reply = await getRoadmap(root)
    if (!reply.ok) return reply
    const plan = reply.plans.find((row) => row.number === match[2])
    if (!plan) return { ok: false, error: 'Unknown roadmap destination.' }
    if (match[1] === 'plan') url += '/blob/develop/docs/roadmap/' + plan.file
    else if (!reply.git.originMatches || !reply.git.branches[plan.branch]?.tracked)
      return { ok: false, error: 'No matching branch on origin. Refresh the roadmap to check again.' }
    else url += '/tree/' + encodeURIComponent(plan.branch)
  }
  try {
    await open(url)
    return { ok: true }
  } catch {
    return { ok: false, error: 'Could not open GitHub. Check your default browser and try again.' }
  }
}
