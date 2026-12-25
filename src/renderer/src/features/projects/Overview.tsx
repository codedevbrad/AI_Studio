import { Camera, Gamepad2, Globe2, Monitor, Palette, Users } from 'lucide-react'
import { overviewLabels, emptyOverview } from '../../../../shared/overview'
import { GameContext } from './CodexBrief'
import type { GameOverview, Project } from './store'
import './overview.css'

const choices = {
  genre: [
    Gamepad2,
    [
      'Survival',
      'Action RPG',
      'Adventure',
      'Horror',
      'Platformer',
      'Puzzle',
      'Shooter',
      'Simulation',
      'Strategy',
      'Racing',
    ],
  ],
  perspective: [
    Camera,
    [
      'First person',
      'Third person',
      'Top-down',
      'Isometric',
      'Side-scrolling',
      'Fixed camera',
      'VR',
    ],
  ],
  artStyle: [
    Palette,
    ['Realistic', 'Stylised 3D', 'Low poly', 'Pixel art', 'Hand-drawn', 'Cel-shaded', 'Voxel'],
  ],
  worldType: [
    Globe2,
    ['Open world', 'Level-based', 'Procedural', 'Sandbox', 'Hub and zones', 'Linear', 'Arena'],
  ],
  multiplayer: [
    Users,
    [
      'Single player',
      'Local co-op',
      'Online co-op',
      'Competitive online',
      'Shared online world',
      'Single player and co-op',
    ],
  ],
  platform: [
    Monitor,
    [
      'Windows PC',
      'macOS',
      'Linux',
      'PlayStation 5',
      'Xbox Series X/S',
      'Nintendo Switch',
      'Android',
      'iOS',
      'VR',
      'PC and consoles',
    ],
  ],
} as const
const keys = Object.keys(overviewLabels) as (keyof GameOverview)[]

interface OverviewProps {
  overview: GameOverview
  onOverview: (value: GameOverview) => void
  description: string
  onDescription: (value: string) => void
}

export function OverviewFields({
  overview,
  onOverview,
  description,
  onDescription,
}: OverviewProps) {
  return (
    <section className="grid min-w-0 gap-4" aria-labelledby="overview-heading">
      <div>
        <h2 id="overview-heading" className="text-lg font-semibold">
          Game overview
        </h2>
        <p className="setup-note">
          Choose a suggestion or type your own answer. You can leave fields open and edit them
          later.
        </p>
      </div>
      <div className="overview-inputs">
        {keys.map((key) => {
          const [Icon, options] = choices[key]
          const id = 'overview-' + key
          return (
            <div key={key} className="project-field">
              <label htmlFor={id} className="overview-label">
                <Icon aria-hidden="true" />
                {overviewLabels[key]}
              </label>
              <input
                type="text"
                id={id}
                list={id + '-options'}
                autoComplete="off"
                maxLength={100}
                placeholder={'e.g. ' + options[0]}
                value={overview[key]}
                onChange={(e) => onOverview({ ...overview, [key]: e.target.value })}
              />
              <datalist id={id + '-options'}>
                {options.map((value) => (
                  <option key={value} value={value} />
                ))}
              </datalist>
            </div>
          )
        })}
      </div>
      <label className="project-field">
        <span className="project-line">
          Description{' '}
          <span className="ml-auto text-xs font-normal tabular-nums text-muted-foreground">
            {description.length} / 2000
          </span>
        </span>
        <textarea
          id="project-description"
          rows={3}
          name="description"
          value={description}
          maxLength={2000}
          onChange={(e) => onDescription(e.target.value)}
          placeholder="What does the player do? Describe the setting, core loop and feel of the game."
        />
      </label>
    </section>
  )
}

export function OverviewSummary({
  project,
  review = false,
}: {
  project: Pick<Project, 'name' | 'description' | 'overview'>
  review?: boolean
}) {
  const overview = project.overview ?? emptyOverview
  const selected = keys.filter((key) => overview[key].trim())
  const description = project.description.trim()
  return (
    <section
      data-game-overview
      className={review ? 'overview-review' : 'panel grid min-w-0 gap-4 p-5'}
    >
      <div className="project-line justify-between">
        <h2 className="text-lg font-semibold">Game overview</h2>
        {!review && <GameContext project={project} />}
      </div>
      {selected.length > 0 && (
        <dl className="overview-facts">
          {selected.map((key) => {
            const Icon = choices[key][0]
            return (
              <div key={key}>
                <dt className="overview-label">
                  <Icon aria-hidden="true" />
                  {overviewLabels[key]}
                </dt>
                <dd data-overview-field={key}>{overview[key].trim()}</dd>
              </div>
            )
          })}
        </dl>
      )}
      {description && <p className="whitespace-pre-wrap text-sm">{description}</p>}
      {!description && !selected.length && (
        <p className="setup-note">
          {review
            ? 'You can add details in Project Settings later.'
            : 'Use Edit to describe the game and give Codex context.'}
        </p>
      )}
    </section>
  )
}
