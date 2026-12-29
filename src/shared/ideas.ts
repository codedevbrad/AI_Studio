export const ideasChannel = 'studio:ideas'
export const ideaSourceChannel = 'studio:idea-source'
export type IdeaSourceReply = { ok: true } | { ok: false; error: string }

export type IdeaStatus = 'inbox' | 'next' | 'progress' | 'done'

export interface Idea {
  id: string
  title: string
  summary: string
  rationale: string
  category: string
  status: IdeaStatus
  phase: string | null
  createdAt: string
  source: { title: string; date: string; threadId?: string } | null
}

export interface IdeasSnapshot {
  revision: number
  categories: string[]
  // Filtering by category gives its priority order, independent of status.
  ideas: Idea[]
}

type Editable = Partial<Pick<Idea, 'summary' | 'rationale' | 'category' | 'status' | 'phase'>>

export type IdeasCommand =
  | { type: 'list' }
  | ({ revision: number } & (
      | ({ type: 'add'; title: string } & Editable)
      | ({ type: 'edit'; id: string; title?: string } & Editable)
      | { type: 'category'; name: string }
      | { type: 'delete' | 'undo'; id: string }
      | { type: 'rank'; id: string; targetId: string; position: 'before' | 'after'; status?: IdeaStatus }
    ))

export type IdeasReply = { ok: true; snapshot: IdeasSnapshot } | { ok: false; error: string }
