import { categories, statuses, workTypes } from '../../shared/game-build.ts'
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

const queries = {
  version: 'SELECT version FROM build_state WHERE project_id=?',
  milestones: `SELECT id,title,description,foundation FROM build_milestones
    WHERE project_id=? ORDER BY position`,
  features: `SELECT f.id,f.title,f.description,f.milestone_id AS milestoneId,f.category,f.kind,f.status,f.foundation
    FROM build_features f LEFT JOIN build_milestones m ON m.project_id=f.project_id AND m.id=f.milestone_id
    WHERE f.project_id=? ORDER BY m.position IS NULL,m.position,f.position`,
  revisions: `SELECT number,created_at AS createdAt,feature_id AS featureId,feature_title AS featureTitle,
    milestone_title AS milestoneTitle,title,kind,independent,reason,verification,employee_id AS employeeId,
    employee_name AS employeeName,commit_hash AS "commit"
    FROM build_revisions WHERE project_id=? ORDER BY number DESC`,
  paths: `SELECT number,path FROM build_revision_paths WHERE project_id=? ORDER BY number,position`,
  links: `SELECT feature_id AS featureId,path FROM build_links WHERE project_id=? ORDER BY rowid`,
}

export function checkBuildSchema(db: DatabaseSync) {
  for (const sql of Object.values(queries)) db.prepare(sql)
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

function snapshot(db: DatabaseSync, projectId: string, version: number): BuildSnapshot {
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
    milestones: milestones.map((m) => ({ ...m, foundation: m.foundation === 1 })),
    features,
    revisions: revisions.map((r) => ({
      ...r,
      independent: r.independent === 1,
      paths: paths.get(r.number) ?? [],
    })),
    links: db.prepare(queries.links).all(projectId) as unknown as BuildSnapshot['links'],
  }
}

const newFeature = `INSERT INTO build_features(id,project_id,milestone_id,title,description,category,kind,status,foundation,position)
  VALUES(?,?,?,?,?,?,?,?,?,?)`

function seedPlanning(db: DatabaseSync, game: string) {
  const planning = randomUUID()
  db.prepare('INSERT INTO build_state(project_id) VALUES(?)').run(game)
  db.prepare(
    `INSERT INTO build_milestones(id,project_id,title,description,foundation,position)
    VALUES(?,?,'Concept & Planning','',1,0)`,
  ).run(planning, game)
  const insert = db.prepare(newFeature)
  insert.run(
    randomUUID(),
    game,
    planning,
    'Game Art Direction',
    '',
    'Art & Assets',
    'Major feature',
    'Planned',
    'art',
    0,
  )
  insert.run(
    randomUUID(),
    game,
    planning,
    'Core Gameplay Ideas',
    '',
    'Gameplay',
    'Major feature',
    'Planned',
    'gameplay',
    1,
  )
}

function feature(db: DatabaseSync, game: string, id: string) {
  const row = db
    .prepare(
      `SELECT f.title,f.milestone_id,f.foundation,f.kind,f.category,f.position,
    m.title AS milestone FROM build_features f
    LEFT JOIN build_milestones m ON m.project_id=f.project_id AND m.id=f.milestone_id
    WHERE f.project_id=? AND f.id=?`,
    )
    .get(game, id)
  ensureBuild(row, 'Choose a feature in this game.')
  return row
}

function saveFeature(db: DatabaseSync, game: string, id: string | null, value: FeatureInput) {
  const { milestoneId, title, description, category, kind, status } = value
  if (milestoneId !== null)
    ensureBuild(
      db
        .prepare('SELECT 1 FROM build_milestones WHERE project_id=? AND id=?')
        .get(game, milestoneId),
      'Choose a milestone in this game.',
    )
  const current = id ? feature(db, game, id) : undefined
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
  // Use a free slot for the swap so the unique order constraint always holds.
  const place = db.prepare(`UPDATE ${table} SET position=? WHERE project_id=? AND id=?`)
  place.run(Number(rows.at(-1)!.position) + 1, game, id)
  place.run(Number(current.position), game, String(other.id))
  place.run(Number(other.position), game, id)
}

function report(db: DatabaseSync, game: string, value: RevisionInput) {
  const { featureId, title, kind, independent, reason, verification, employeeId, commit, paths } =
    value
  const card = feature(db, game, featureId)
  const outside = independent || card.milestone_id === null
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
    new Date().toISOString(),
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

function change(db: DatabaseSync, game: string, action: BuildChange) {
  switch (action.type) {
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

// ProjectDatabase keeps authorization, first-read seeding and each mutation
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
    if (!row) seedPlanning(db, projectId)
    return snapshot(db, projectId, Number(row?.version ?? 0))
  }
  const result = db
    .prepare('UPDATE build_state SET version=version+1 WHERE project_id=? AND version=?')
    .run(projectId, action.version)
  ensureBuild(result.changes, 'Game Build changed. Refresh before saving.')
  change(db, projectId, action)
  return snapshot(db, projectId, action.version + 1)
}
