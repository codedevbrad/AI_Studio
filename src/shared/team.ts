import type { Appearance } from './appearance'

export const workforceChannel = 'studio:workforce'
export const teamChannel = 'studio:team'

export interface Profile {
  appearance?: Appearance
  name: string
  role: string
  specialisation: string
  seniority: string
  responsibilities: string
  personality: string
  colour: string
}

export interface Employee extends Profile {
  id: string
  archived: boolean
}

// These labels describe manual plans. Null means no status has been declared.
export const manualStatuses = [
  'available',
  'planning',
  'working',
  'waiting',
  'reviewing',
  'blocked',
  'error',
  'offline',
] as const
export type ManualStatus = (typeof manualStatuses)[number]

// Reporting and lead references always use employee IDs within this game.
export interface Membership {
  id: string
  employeeId: string
  role: string
  departmentId: string | null
  managerId: string | null
  allocation: number
  otherAllocation: number
  status: ManualStatus | null
  desk: number | null
}

export interface DepartmentFields {
  name: string
  icon: string
  colour: string
  description: string
}

export interface Department extends DepartmentFields {
  id: string
  leadId: string | null
}

export interface TeamSnapshot {
  revision: number
  employees: Employee[]
  members: Membership[]
  departments: Department[]
  leadId: string | null
  history: { id: string; employeeId: string | null; at: string; message: string }[]
}

export type TeamMutation =
  | { type: 'status'; employeeId: string; status: ManualStatus | null }
  | { type: 'seat'; employeeId: string; desk: number | null }
  | { type: 'autoSeat' }
  | { type: 'fillDepartments' }
  | { type: 'recruitToDepartment'; departmentId: string; employeeId: string }
  | { type: 'create'; profile: Profile; join: boolean }
  | { type: 'edit'; employeeId: string; profile: Profile }
  | { type: 'recruit' | 'remove' | 'archive' | 'restore'; employeeId: string }
  | { type: 'addDepartment'; fields: DepartmentFields }
  | { type: 'editDepartment'; departmentId: string; fields: DepartmentFields }
  | { type: 'moveDepartment'; departmentId: string; direction: -1 | 1 }
  | { type: 'retireDepartment'; departmentId: string }
  | { type: 'lead'; departmentId: string | null; employeeId: string | null }
  | {
      type: 'assign'
      employeeId: string
      departmentId: string | null
      managerId: string | null
      role: string
      allocation: number
    }

export type TeamAction = { type: 'read' } | (TeamMutation & { revision: number })
export type TeamReply = { ok: true; team: TeamSnapshot } | { ok: false; error: string }
