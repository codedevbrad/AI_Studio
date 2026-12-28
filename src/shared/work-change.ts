export const workChangedChannel = 'studio:work-changed'
export interface WorkChange {
  projectId: string
  tasks: boolean
  sessions: boolean
  activity: boolean
  files: boolean
}
export type WorkKind = Exclude<keyof WorkChange, 'projectId'>
