import type { Category } from './game-build'
export const taskChannel = 'studio:tasks'
export const maxDeliveryReports = 8
export const priorities = ['Low', 'Medium', 'High', 'Critical'] as const
export type Priority = (typeof priorities)[number]
export interface TaskCheck {
  text: string
  done: boolean
}
export interface TaskFields {
  title: string
  description: string
  category: Category
  priority: Priority
  dueDate: string | null
  effortMinutes: number | null
  tokenEstimate: number | null
  subtasks: TaskCheck[]
  criteria: TaskCheck[]
}
export interface TaskSkill {
  id: string
  name: string
  version: number
}
export interface Assignment {
  ownerId: string
  reviewerId: string
  departmentId: string
  skillIds: string[]
  instructions: string
}
export const taskStatuses = [
  'Backlog',
  'Planning',
  'Assigned',
  'In progress',
  'Internal review',
  'Awaiting approval',
  'Completed',
  'Cancelled',
] as const
export type TaskStatus = (typeof taskStatuses)[number]
export type HoldKind = 'Blocked' | 'Waiting'
export interface Task extends TaskFields {
  id: string
  number: number
  featureId: string
  status: TaskStatus
  position: number
  // Derived from the feature's current milestone. It is never accepted on a task write.
  locked: boolean
  dependencies: string[]
  hold: { kind: HoldKind; reason: string } | null
  assignment:
    | (Assignment & {
        ownerName: string
        reviewerName: string
        departmentName: string
        skills: TaskSkill[]
      })
    | null
  createdAt: string
  updatedAt: string
}
// Optional, immutable references on one submission. Neither grants approval.
export interface SubmissionLinks {
  reportIds?: string[]
  rehearsalRunId?: string
}
export interface TaskReview extends SubmissionLinks {
  kind: 'Submitted' | 'Changes requested' | 'Review passed' | 'Rejected' | 'Approved'
  policy: 'Routine' | 'Significant' | 'Critical'
  ownerName: string
  reviewerName: string
}
export interface TaskEvent {
  review?: TaskReview
  taskId: string
  at: string
  actor: string
  message: string
  reason: string
  featureTitle: string
  milestoneTitle: string | null
}
export interface TaskSnapshot {
  projectId: string
  version: number
  tasks: Task[]
  history: TaskEvent[]
}
export type TaskChange =
  | { type: 'plan'; featureId: string; entries: TaskFields[] }
  | ({ type: 'move'; id: string; to: TaskStatus; beforeId: string | null; reason: string } & SubmissionLinks)
  | ({ type: 'transition'; id: string; to: TaskStatus; reason: string } & SubmissionLinks)
  | { type: 'dependencies'; id: string; dependencies: string[]; reason: string }
  | { type: 'hold'; id: string; hold: HoldKind | null; reason: string }
  | { type: 'save'; id: string | null; featureId: string; value: TaskFields; reason: string }
  | {
      type: 'assign'
      id: string
      value: Assignment | null
      teamRevision: number
      skillRevision: number
      reason: string
    }
export type TaskAction = { type: 'read' } | (TaskChange & { version: number })
export type TaskReply = { ok: true; snapshot: TaskSnapshot } | { ok: false; error: string }
