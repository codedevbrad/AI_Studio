import type { SkillAction, SkillReply } from './skills'
import type { WorkforceSnapshot } from './staffing'
import type { TeamAction, TeamReply } from './team'
import type { RepositoryAction, RepositoryReply } from './repositories'
import type { GameRoadmapAction, GameRoadmapReply } from './game-roadmap'
import type { WorkspacePreferences } from './projects'
import type { LoftView } from './loft'
import type { RoadmapLinkReply, RoadmapReply, RoadmapTarget } from './roadmap'
import type { ProjectAction, ProjectReply } from './projects'
export const runtimeChannel = 'studio:runtime'

export interface RuntimeInfo {
  app: string
  electron: string
  chromium: string
  node: string
  sqlite: string
}

export interface StudioBridge {
  workforce(): Promise<WorkforceSnapshot | null>
  projects(action: ProjectAction): Promise<ProjectReply>
  onProjectsChanged(listener: () => void): () => void
  skills(id: string, action: SkillAction): Promise<SkillReply>
  team(id: string, action: TeamAction): Promise<TeamReply>
  loft(id: string, view: LoftView | null): Promise<LoftView | null>
  workspace(id: string, value: WorkspacePreferences | null): Promise<WorkspacePreferences | null>
  repository(id: string, action: RepositoryAction): Promise<RepositoryReply>
  gameRoadmap(id: string, action: GameRoadmapAction): Promise<GameRoadmapReply>
  getRoadmap(): Promise<RoadmapReply>
  openRoadmapLink(target: RoadmapTarget): Promise<RoadmapLinkReply>
  getRuntime(): Promise<RuntimeInfo>
}
