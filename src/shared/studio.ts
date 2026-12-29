import type { InspirationCommand, InspirationReply, Metadata } from './inspiration'
import type { IdeasCommand, IdeasReply, IdeaSourceReply } from './ideas'
import type { IntegrationAction, IntegrationReply } from './integration'
import type { WorkChange } from './work-change'
import type { WorkQuery, WorkReply, SessionControl, ControlReply } from './work-sessions'
import type { LiveReply } from './live-review'
import type { TimelineReply } from './runs'
import type { RunReply } from './runs'
import type { BriefAction, BriefReply } from './execution-brief'
import type { ActivitySearchReply, ActivitySearchQuery } from './activity-search'
import type { ActivityReply, SignalsReply } from './activity'
import type { TaskAction, TaskReply } from './tasks'
import type { FileReply, FileRequest } from './game-files'
import type { BuildAction, BuildReply } from './game-build'
import type { SkillAction, SkillReply } from './skills'
import type { WorkforceSnapshot } from './staffing'
import type { TeamAction, TeamReply } from './team'
import type { RepositoryAction, RepositoryReply } from './repositories'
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
  inspiration(command: InspirationCommand): Promise<InspirationReply>
  importReferences(files: File[], metadata: Metadata): Promise<InspirationReply>
  ideas(command: IdeasCommand): Promise<IdeasReply>
  openIdeaSource(id: string): Promise<IdeaSourceReply>
  workforce(): Promise<WorkforceSnapshot | null>
  controlSession(id: string, action: SessionControl): Promise<ControlReply>
  workSessions(id: string, query: WorkQuery): Promise<WorkReply>
  executionBrief(id: string, action: BriefAction): Promise<BriefReply>
  runs(id: string, action: { type: 'read'; focusId?: string }): Promise<RunReply>
  runTimeline(id: string): Promise<TimelineReply>
  liveReview(id:string, action: { type: 'read' }):Promise<LiveReply>
  projects(action: ProjectAction): Promise<ProjectReply>
  onProjectsChanged(listener: () => void): () => void
  skills(id: string, action: SkillAction): Promise<SkillReply>
  gameFiles(id: string, action: FileRequest): Promise<FileReply>
  gameBuild(id: string, action: BuildAction): Promise<BuildReply>
  activity(id: string, before?: number): Promise<ActivityReply>
  activitySignals(id: string): Promise<SignalsReply>
  activitySearch(id: string, query: ActivitySearchQuery): Promise<ActivitySearchReply>
  activityAlerts(id: string, enabled?: boolean): Promise<boolean | null>
  activityRead(id: string, through?: number): Promise<number | null>
  onWorkChanged(listener: (notice: WorkChange) => void): () => void
  onActivityChanged(listener: (id: string) => void): () => void
  tasks(id: string, action: TaskAction): Promise<TaskReply>
  team(id: string, action: TeamAction): Promise<TeamReply>
  loft(id: string, view: LoftView | null): Promise<LoftView | null>
  workspace(id: string, value: WorkspacePreferences | null): Promise<WorkspacePreferences | null>
  repository(id: string, action: RepositoryAction): Promise<RepositoryReply>
  getRoadmap(): Promise<RoadmapReply>
  openRoadmapLink(target: RoadmapTarget): Promise<RoadmapLinkReply>
  getRuntime(): Promise<RuntimeInfo>
  integration(action: IntegrationAction): Promise<IntegrationReply>
}
