export const briefChannel = 'studio:execution-brief'
export interface BriefScope {
  taskId: string
  inputs: string[]
  outputs: string[]
}
export type BriefAction = BriefScope & ({ type: 'preview' } | { type: 'copy'; revision: string })
export interface ExecutionBrief {
  text: string
  references: string[]
  blockers: string[]
  warnings: string[]
  revision: string
}
export type BriefReply =
  { ok: true; brief: ExecutionBrief; copied: boolean } | { ok: false; error: string }
