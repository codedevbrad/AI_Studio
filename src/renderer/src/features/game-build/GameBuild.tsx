import { ChevronDown, Flag, Gamepad2, Palette, SquareArrowOutUpRight } from 'lucide-react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { projectURL } from '@/features/projects/common'
import { overviewLabels } from '../../../../shared/overview'
import type { GameOverview, Project } from '../../../../shared/projects'
import './game-build.css'

const foundations = [
  {
    key: 'art',
    title: 'Game Art Direction',
    category: 'Art & Assets',
    icon: Palette,
    question: 'What should the world look and feel like?',
    fields: ['artStyle', 'worldType'],
  },
  {
    key: 'gameplay',
    title: 'Core Gameplay Ideas',
    category: 'Gameplay',
    icon: Gamepad2,
    question: 'What will players do, and what keeps them coming back?',
    fields: ['genre', 'perspective', 'multiplayer', 'platform'],
  },
] as const

function ProjectBrief({
  project,
  fields,
}: {
  project: Project
  fields: readonly (keyof GameOverview)[]
}) {
  const facts = fields.filter((key) => project.overview?.[key])
  return (
    <div className="build-brief">
      {facts.length ? (
        <dl>
          {facts.map((key) => (
            <div key={key}>
              <dt>{overviewLabels[key]}</dt>
              <dd>{project.overview?.[key]}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p>No details yet. Add them to the game overview in Project Settings.</p>
      )}
      <Button asChild size="sm" variant="outline">
        <Link to={projectURL(project.id) + '/settings'}>
          Project Settings <SquareArrowOutUpRight aria-hidden="true" />
        </Link>
      </Button>
    </div>
  )
}

export function GameBuild({ project }: { project: Project }) {
  return (
    <section className="project-page game-build" data-game-build aria-labelledby="build-heading">
      <div className="build-header">
        <h1 id="build-heading">Game Build</h1>
        <span>{project.name}</span>
      </div>
      <details className="build-milestone" open>
        <summary>
          <Flag aria-hidden="true" size={18} />
          <span>Concept &amp; Planning</span>
          <small>{foundations.length} cards</small>
          <ChevronDown aria-hidden="true" size={18} />
        </summary>
        <div className="build-cards">
          {foundations.map(({ key, title, category, icon: Icon, question, fields }) => (
            <details className="build-card" key={key} data-foundation={key}>
              <summary>
                <span className="build-cover">
                  <span className="build-category">
                    <Icon size={15} aria-hidden="true" />
                    {category}
                  </span>
                </span>
                <span className="build-card-text">
                  <strong>{title}</strong>
                  <ChevronDown aria-hidden="true" size={18} />
                  <span>{question}</span>
                </span>
              </summary>
              <ProjectBrief project={project} fields={fields} />
            </details>
          ))}
        </div>
      </details>
    </section>
  )
}
