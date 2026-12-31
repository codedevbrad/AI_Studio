import { categories, statuses, workTypes } from '../../shared/game-build.ts'
import { availableCards, milestonePlan } from '../../shared/milestone-plan.ts'
import { addPlanColumns } from './schema.ts'
import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import type {
  BuildChange,
  BuildRevision,
  BuildSnapshot,
  Feature,
  FeatureInput,
  Milestone,
  RevisionInput,
} from '../../shared/game-build'
import { ensureBuild, parseBuildAction } from './validation.ts'
import { readFileRecords, saveFileNote, saveScene } from './file-records.ts'

// Restore validates v12 backups before upgrading a separate copy.
function planQueries(current: boolean) {
  return {
    milestones: `SELECT id,title,description,foundation
      ${current ? ',template_key AS templateKey,approved_at AS approvedAt' : ''}
      FROM build_milestones WHERE project_id=? ORDER BY position`,
    features: `SELECT f.id,f.title,f.description,f.milestone_id AS milestoneId,f.category,f.kind,f.status,f.foundation
      ${current ? ',f.suggestion_key AS suggestionKey' : ''}
      FROM build_features f LEFT JOIN build_milestones m ON m.project_id=f.project_id AND m.id=f.milestone_id
      WHERE f.project_id=? ORDER BY m.position IS NULL,m.position,f.position`,
  }
}

const queries = {
  ...planQueries(true),
  version: 'SELECT version FROM build_state WHERE project_id=?',
  revisions: `SELECT number,created_at AS createdAt,feature_id AS featureId,feature_title AS featureTitle,
    milestone_title AS milestoneTitle,title,kind,independent,reason,verification,employee_id AS employeeId,
    employee_name AS employeeName,commit_hash AS "commit"
    FROM build_revisions WHERE project_id=? ORDER BY number DESC`,
  paths: `SELECT number,path FROM build_revision_paths WHERE project_id=? ORDER BY number,position`,
  links: `SELECT feature_id AS featureId,path FROM build_links WHERE project_id=? ORDER BY rowid`,
}

export function checkBuildSchema(db: DatabaseSync, version = 13) {
  for (const sql of Object.values({ ...queries, ...planQueries(version >= 13) })) db.prepare(sql)
  const incomplete = db
    .prepare(
      `SELECT 1 FROM build_state b WHERE
    NOT EXISTS (SELECT 1 FROM build_milestones m WHERE m.project_id=b.project_id AND foundation=1)
    OR (SELECT count(*) FROM build_features f JOIN build_milestones m
        ON m.project_id=f.project_id AND m.id=f.milestone_id
        WHERE f.project_id=b.project_id AND m.foundation=1 AND f.foundation IS NOT NULL)<>2
    LIMIT 1`,
    )
    .get()
  ensureBuild(!incomplete, 'This Game Build is missing its planning cards.')
}

function readPlan(db: DatabaseSync, projectId: string) {
  const milestones = db.prepare(queries.milestones).all(projectId) as unknown as (Omit<
    Milestone,
    'foundation'
  > & { foundation: number })[]
  const features = db.prepare(queries.features).all(projectId) as unknown as Feature[]
  ensureBuild(
    milestones[0]?.foundation === 1 &&
      features[0]?.foundation === 'art' &&
      features[1]?.foundation === 'gameplay' &&
      features[0].milestoneId === milestones[0].id &&
      features[1].milestoneId === milestones[0].id,
    'This Game Build is missing its planning cards.',
  )
  ensureBuild(
    features.every(
      (f) =>
        categories.includes(f.category) &&
        statuses.includes(f.status) &&
        workTypes.includes(f.kind),
    ),
    'Check your backup. A Game Build entry has an unsupported category, status or type.',
  )
  return {
    milestones: milestones.map((m) => ({ ...m, foundation: m.foundation === 1 })),
    features,
  }
}

function snapshot(db: DatabaseSync, projectId: string, version: number): BuildSnapshot {
  const paths = new Map<number, string[]>()
  for (const row of db.prepare(queries.paths).iterate(projectId)) {
    const number = Number(row.number)
    const list = paths.get(number) ?? []
    list.push(String(row.path))
    paths.set(number, list)
  }
  const revisions = db.prepare(queries.revisions).all(projectId) as unknown as (Omit<
    BuildRevision,
    'independent' | 'paths'
  > & { independent: number })[]
  return {
    projectId,
    version,
    ...readPlan(db, projectId),
    ...readFileRecords(db, projectId),
    revisions: revisions.map((r) => ({
      ...r,
      independent: r.independent === 1,
      paths: paths.get(r.number) ?? [],
    })),
    links: db.prepare(queries.links).all(projectId) as unknown as BuildSnapshot['links'],
  }
}

const newFeature = `INSERT INTO build_features(id,project_id,milestone_id,title,description,
  category,kind,status,foundation,position,suggestion_key) VALUES(?,?,?,?,?,?,?,?,?,?,?)`

// Both project registration and migration already own an immediate transaction.
// A pristine v12 game keeps its planning milestone and two pinned card IDs.
export function seedPlanning(db: DatabaseSync, game: string, existing?: string) {
  const planning = existing ?? randomUUID()
  const first = milestonePlan[0]!
  if (!existing) db.prepare('INSERT INTO build_state(project_id) VALUES(?)').run(game)
  const insertMilestone = db.prepare(`INSERT INTO build_milestones
    (id,project_id,title,description,foundation,position,template_key) VALUES(?,?,?,?,?,?,?)`)
  for (const [position, entry] of milestonePlan.entries()) {
    if (existing && position === 0) {
      db.prepare(
        'UPDATE build_milestones SET description=?, template_key=? WHERE project_id=? AND id=?',
      ).run(entry.description, entry.key, game, existing)
    } else {
      insertMilestone.run(
        position ? randomUUID() : planning,
        game,
        entry.title,
        entry.description,
        Number(position === 0),
        position,
        entry.key,
      )
    }
  }
  const insert = db.prepare(newFeature)
  for (const [position, card] of first.cards.entries()) {
    const foundation = position < 2 ? card.key : null
    if (existing && foundation) {
      db.prepare(
        `UPDATE build_features SET description=?, suggestion_key=?
        WHERE project_id=? AND milestone_id=? AND foundation=?`,
      ).run(card.description, card.key, game, existing, foundation)
    } else {
      insert.run(
        randomUUID(),
        game,
        planning,
        card.title,
        card.description,
        card.category,
        card.kind,
        'Planned',
        foundation,
        position,
        card.key,
      )
    }
  }
}

export function upgradePlanning(db: DatabaseSync) {
  addPlanColumns(db)
  const games = db
    .prepare(
      `SELECT p.id,b.version FROM projects p
    LEFT JOIN build_state b ON b.project_id=p.id
    WHERE b.project_id IS NULL OR (b.version=0 AND
      NOT EXISTS (SELECT 1 FROM build_revisions r WHERE r.project_id=p.id) AND
      NOT EXISTS (SELECT 1 FROM build_links l WHERE l.project_id=p.id))`,
    )
    .all()
  for (const row of games) {
    const id = String(row.id)
    if (row.version === null) {
      seedPlanning(db, id)
      continue
    }
    // A zero counter alone isn't enough to conclude there is no user work.
    const { milestones, features } = readPlan(db, id)
    const planning = milestones[0]!
    if (
      milestones.length === 1 &&
      features.length === 2 &&
      planning.title === 'Concept & Planning' &&
      !planning.description &&
      !planning.approvedAt &&
      !planning.templateKey &&
      features.every(
        (f, i) =>
          !f.description &&
          !f.suggestionKey &&
          f.status === 'Planned' &&
          f.kind === 'Major feature' &&
          f.title === (i ? 'Core Gameplay Ideas' : 'Game Art Direction') &&
          f.category === (i ? 'Gameplay' : 'Art & Assets'),
      )
    ) {
      seedPlanning(db, id, planning.id)
    }
  }
}

const locked = 'Reopen the approved milestone before editing it or its features.'

function editableMilestone(db: DatabaseSync, game: string, id: string) {
  const row = db
    .prepare('SELECT approved_at FROM build_milestones WHERE project_id=? AND id=?')
    .get(game, id)
  ensureBuild(row, 'Choose a milestone in this game.')
  ensureBuild(row.approved_at === null, locked)
}

function feature(db: DatabaseSync, game: string, id: string, independentRevision = false) {
  const row = db
    .prepare(
      `SELECT f.title,f.milestone_id,f.foundation,f.kind,f.category,f.position,f.status,
    m.title AS milestone,m.approved_at FROM build_features f
    LEFT JOIN build_milestones m ON m.project_id=f.project_id AND m.id=f.milestone_id
    WHERE f.project_id=? AND f.id=?`,
    )
    .get(game, id)
  ensureBuild(row, 'Choose a feature in this game.')
  ensureBuild(independentRevision || row.approved_at === null, locked)
  return row
}

// A cancelled task is outside the scope. A cancelled prerequisite of a
// required task is still unmet, even when that task was completed earlier.
// Read the current feature placement and full graph in the write transaction.
function requireFinishedWork(
  db: DatabaseSync,
  game: string,
  scope: 'feature' | 'milestone',
  id: string,
) {
  const column = scope === 'feature' ? 'f.id' : 'f.milestone_id'
  const unfinished = db.prepare(`WITH RECURSIVE required(id) AS (
      SELECT t.id FROM tasks t
      JOIN build_features f ON f.project_id=t.project_id AND f.id=t.feature_id
      WHERE t.project_id=? AND ${column}=? AND t.status<>'Cancelled'
      UNION
      SELECT d.prerequisite_id FROM task_dependencies d
      JOIN required r ON r.id=d.task_id WHERE d.project_id=?
    )
    SELECT 1 FROM required r LEFT JOIN tasks t ON t.project_id=? AND t.id=r.id
    WHERE t.status IS NOT 'Completed' LIMIT 1`).get(game, id, game, game)
  ensureBuild(!unfinished, 'Finish or cancel open tasks and resolve unmet prerequisites first.')
}

function saveFeature(
  db: DatabaseSync,
  game: string,
  id: string | null,
  value: FeatureInput,
  suggestionKey: string | null = null,
) {
  const { milestoneId, title, description, category, kind, status } = value
  if (milestoneId !== null) editableMilestone(db, game, milestoneId)
  const current = id ? feature(db, game, id) : undefined
  // Follow-up work never silently undoes an earlier decision or prevents a
  // move. A fresh Done decision and each approval must check the work again.
  if (id && status === 'Done' && current?.status !== 'Done')
    requireFinishedWork(db, game, 'feature', id)
  if (current?.foundation)
    ensureBuild(
      current.title === title &&
        current.category === category &&
        current.kind === kind &&
        current.milestone_id === milestoneId,
      'Only the description and status of a planning card can change.',
    )
  const position =
    current?.milestone_id === milestoneId
      ? Number(current.position)
      : Number(
          db
            .prepare(
              `SELECT coalesce(max(position)+1,0) AS position FROM build_features
      WHERE project_id=? AND milestone_id IS ?`,
            )
            .get(game, milestoneId)?.position,
        )
  if (id === null) {
    db.prepare(newFeature).run(
      randomUUID(),
      game,
      milestoneId,
      title,
      description,
      category,
      kind,
      status,
      null,
      position,
      suggestionKey,
    )
  } else {
    db.prepare(
      `UPDATE build_features SET milestone_id=?,title=?,description=?,category=?,kind=?,status=?,position=?
      WHERE project_id=? AND id=?`,
    ).run(milestoneId, title, description, category, kind, status, position, game, id)
  }
}

function move(db: DatabaseSync, game: string, action: Extract<BuildChange, { type: 'move' }>) {
  const { target, id, direction } = action
  const cards = target === 'feature'
  const table = cards ? 'build_features' : 'build_milestones'
  const group = cards ? feature(db, game, id).milestone_id : null
  const rows = db
    .prepare(
      `SELECT id,position,foundation FROM ${table}
    WHERE project_id=?${cards ? ' AND milestone_id IS ?' : ''} ORDER BY position`,
    )
    .all(game, ...(cards ? [group ?? null] : []))
  const index = rows.findIndex((row) => row.id === id)
  const current = rows[index]
  const other = rows[index + direction]
  ensureBuild(
    current && other && !current.foundation && !other.foundation,
    'Cannot move past this boundary or a pinned item.',
  )
  if (!cards) {
    editableMilestone(db, game, id)
    editableMilestone(db, game, String(other.id))
  }
  // Use a free slot for the swap so the unique order constraint always holds.
  const place = db.prepare(`UPDATE ${table} SET position=? WHERE project_id=? AND id=?`)
  place.run(Number(rows.at(-1)!.position) + 1, game, id)
  place.run(Number(current.position), game, String(other.id))
  place.run(Number(other.position), game, id)
}

function report(db: DatabaseSync, game: string, value: RevisionInput) {
  const { employeeId } = value
  let employeeName: string | null = null
  if (employeeId !== null) {
    const member = db
      .prepare(
        `SELECT e.name FROM memberships m JOIN employees e ON m.employee_id=e.id
      WHERE m.project_id=? AND e.id=? AND e.archived=0`,
      )
      .get(game, employeeId)
    ensureBuild(member, 'Choose a current member of this game.')
    employeeName = String(member.name)
  }
  insertRevision(db, game, value, employeeName, new Date().toISOString())
}

// Task approvals use the assignment and timestamp preserved in review history.
// Manual entries must first resolve a current employee in report().
export function insertRevision(
  db: DatabaseSync, game: string, value: RevisionInput, employeeName: string | null, at: string,
) {
  const { featureId, title, kind, independent, reason, verification, employeeId, commit, paths } = value
  const card = feature(db, game, featureId, independent)
  const outside = independent || card.milestone_id === null
  const number = Number(
    db
      .prepare(
        `SELECT coalesce(max(number)+1,1) AS n FROM build_revisions
    WHERE project_id=?`,
      )
      .get(game)?.n,
  )
  db.prepare(
    `INSERT INTO build_revisions(project_id,number,created_at,feature_id,feature_title,milestone_title,
    title,kind,independent,reason,verification,employee_id,employee_name,commit_hash)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).run(
    game,
    number,
    at,
    featureId,
    String(card.title),
    outside ? null : (card.milestone ?? null),
    title,
    kind,
    Number(outside),
    reason,
    verification,
    employeeId,
    employeeName,
    commit,
  )
  const add = db.prepare(`INSERT INTO build_revision_paths(project_id,number,position,path)
    SELECT project_id,?,?,path FROM build_links WHERE project_id=? AND feature_id=? AND path_key=?`)
  paths.forEach((path, index) => {
    ensureBuild(
      add.run(number, index, game, featureId, path.toLowerCase()).changes,
      'Only files linked to this feature can be included in its revision.',
    )
  })
}

function approve(db: DatabaseSync, game: string, id: string) {
  editableMilestone(db, game, id)
  const ready = db
    .prepare(
      `SELECT 1 FROM build_features WHERE project_id=? AND milestone_id=?
    GROUP BY milestone_id HAVING count(*) = sum(status='Done')`,
    )
    .get(game, id)
  ensureBuild(ready, 'Add at least one feature and mark every feature Done before approval.')
  requireFinishedWork(db, game, 'milestone', id)
  db.prepare('UPDATE build_milestones SET approved_at=? WHERE project_id=? AND id=?').run(
    new Date().toISOString(),
    game,
    id,
  )
}

function suggest(db: DatabaseSync, game: string, id: string, key: string | null) {
  const { milestones, features } = readPlan(db, game)
  const milestone = milestones.find((m) => m.id === id)
  ensureBuild(milestone, 'Choose a milestone in this game.')
  ensureBuild(!milestone.approvedAt, locked)
  const remaining = availableCards(milestone, features).filter(
    (card) => key === null || card.key === key,
  )
  ensureBuild(
    remaining.length,
    'This suggestion is unavailable or already added. Refresh Game Build.',
  )
  for (const { key, title, description, category, kind } of remaining) {
    saveFeature(
      db,
      game,
      null,
      {
        milestoneId: id,
        title,
        description,
        category,
        kind,
        status: 'Planned',
      },
      key,
    )
  }
}

function change(db: DatabaseSync, game: string, action: BuildChange) {
  switch (action.type) {
    case 'pack':
      feature(db, game, action.featureId)
      db.prepare(action.enabled
        ? 'INSERT INTO feature_packs(project_id,feature_id) VALUES(?,?) ON CONFLICT DO NOTHING'
        : 'DELETE FROM feature_packs WHERE project_id=? AND feature_id=?'
      ).run(game, action.featureId)
      return
    case 'scene':
      feature(db, game, action.featureId)
      return saveScene(db, game, action.featureId, action.value)
    case 'file-note': {
      const approved = db.prepare(`SELECT 1 FROM build_links l
        JOIN build_features f ON f.project_id=l.project_id AND f.id=l.feature_id
        JOIN build_milestones m ON m.project_id=f.project_id AND m.id=f.milestone_id
        WHERE l.project_id=? AND l.path_key=? AND m.approved_at IS NOT NULL LIMIT 1`)
        .get(game, action.value.path.toLowerCase())
      ensureBuild(!approved, locked)
      return saveFileNote(db, game, action.value)
    }
    case 'approve':
      return approve(db, game, action.id)
    case 'reopen': {
      const result = db
        .prepare(
          `UPDATE build_milestones SET approved_at=NULL
        WHERE project_id=? AND id=? AND approved_at IS NOT NULL`,
        )
        .run(game, action.id)
      ensureBuild(result.changes, 'Choose an approved milestone in this game.')
      return
    }
    case 'suggest':
      return suggest(db, game, action.id, action.key)
    case 'milestone': {
      const {
        id,
        value: { title, description },
      } = action
      if (id === null) {
        db.prepare(
          `INSERT INTO build_milestones(id,project_id,title,description,foundation,position)
          SELECT ?,?,?,?,0,max(position)+1 FROM build_milestones WHERE project_id=?`,
        ).run(randomUUID(), game, title, description, game)
      } else {
        editableMilestone(db, game, id)
        const result = db
          .prepare(
            `UPDATE build_milestones SET title=?,description=?
          WHERE project_id=? AND id=? AND (foundation=0 OR title=?)`,
          )
          .run(title, description, game, id, title)
        ensureBuild(
          result.changes,
          'Choose a milestone in this game and keep the planning title unchanged.',
        )
      }
      return
    }
    case 'feature':
      return saveFeature(db, game, action.id, action.value)
    case 'move':
      return move(db, game, action)
    case 'revision':
      return report(db, game, action.value)
    case 'link':
    case 'unlink': {
      const { featureId, path } = action
      feature(db, game, featureId)
      const key = path.toLowerCase()
      if (action.type === 'link') {
        const added = db
          .prepare(
            `INSERT INTO build_links(project_id,feature_id,path,path_key)
          VALUES(?,?,?,?) ON CONFLICT DO NOTHING`,
          )
          .run(game, featureId, path, key)
        ensureBuild(added.changes, 'This file is already linked to the feature.')
      } else {
        const removed = db
          .prepare(
            `DELETE FROM build_links
          WHERE project_id=? AND feature_id=? AND path_key=?`,
          )
          .run(game, featureId, key)
        ensureBuild(removed.changes, 'This file is not linked to the feature.')
      }
      return
    }
  }
}

// ProjectDatabase keeps authorization, versioning and each mutation
// inside a single immediate transaction. A rejected write consumes no version.
export function applyBuildAction(
  db: DatabaseSync,
  projectId: string,
  input: unknown,
): BuildSnapshot {
  ensureBuild(
    typeof projectId === 'string' &&
      db
        .prepare(
          `SELECT 1 FROM selection s JOIN projects p ON p.id=s.project_id
    WHERE s.singleton=1 AND p.archived=0 AND p.id=?`,
        )
        .get(projectId),
    'Open this game first.',
  )
  const action = parseBuildAction(input)
  if (action.type === 'read') {
    const row = db.prepare(queries.version).get(projectId)
    ensureBuild(row, 'This game is missing its plan. Check the studio backup.')
    return snapshot(db, projectId, Number(row.version))
  }
  const result = db
    .prepare('UPDATE build_state SET version=version+1 WHERE project_id=? AND version=?')
    .run(projectId, action.version)
  ensureBuild(result.changes, 'Game Build changed. Refresh before saving.')
  change(db, projectId, action)
  return snapshot(db, projectId, action.version + 1)
}
